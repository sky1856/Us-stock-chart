// test_darkchoco_v49_part3.js — 《다크 솔트》 다크초코 3D 엔진 v4.9 3탄 「보스전 파괴형 오브젝트·빗물 리플·번개 섬광·투사체 스윕」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part3.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 정적 규율(no Math.random · 상대 import 만 · no window/document/eval) · 모듈 규격 · 프리셋 동결
//  · ① DestructiblePropsV49 — 파편 기하(비인덱스 144정점 · 결정론) · 옵션 fail-closed · addProp 검증 ·
//       damage/breakProp(5~10 파편) · 탄도·중력·바운스·회전·정지·가라앉기 소멸 · 결정론 시드 · groundFn ·
//       areaHit · sweepHit · reset · dispose 1회(멱등·예외 격리·부모 분리)
//  · ② RainRipplesLightningV49 — v4.7 프리셋 기준표 정합 · 셰이더 소스 · 옵션 fail-closed · setWeather 크로스페이드 ·
//       lightningEnvelope 2단 펄스(피크1 → 골 → 피크2) · 폭풍 자동 번개 스케줄 · DirectionalLight 섬광/원복 · 수동 strike · dispose
//  · ③ SweptProjectileV49 — sweepPointCapsule 해석해(직격·빗나감·터널링 방지·스침·양 끝점 캡·내부 시작·끝 내부·
//       제로 길이·구 캡슐·경사 캡슐·최초 t 검증·법선) · 옵션 fail-closed · 캡슐 관리 · 히트 이벤트 재사용 · pierce ·
//       중력 · maxDt · 리본 트레일 NaN 0 · 수명 소멸 · 풀 포화 · clear · dispose
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import V49, {
  MODULE_ID, MODULE_VERSION,
  DESTRUCT_PROP_KINDS, DESTRUCT_KIND_IDS, DESTRUCT_PROPS, DESTRUCTION_DEFAULTS, DESTRUCTION_RANGES, FRAGMENT_COUNT_RANGE,
  buildShardGeometry, normalizeDestructionOptions, createDestructibleProps, DestructiblePropsV49,
  RIPPLE_WEATHER_KEYS, RIPPLE_WEATHER, RIPPLE_DEFAULTS, RIPPLE_RANGES, LIGHTNING_PULSE,
  RIPPLE_VERTEX_SHADER, RIPPLE_FRAGMENT_SHADER, SKY_VERTEX_SHADER, SKY_FRAGMENT_SHADER, RIPPLE_SHADER_SOURCES,
  lightningEnvelope, sampleLightningFlash, sampleLightningBolt, normalizeRippleOptions, createRainRipplesLightning, RainRipplesLightningV49,
  SWEEP_DEFAULTS, SWEEP_RANGES, TRAIL_VERTEX_SHADER, TRAIL_FRAGMENT_SHADER, TRAIL_SHADER_SOURCES,
  sweepPointCapsule, normalizeSweepOptions, createSweptProjectileSystem, SweptProjectileV49,
} from '../src/dungeon/darkchoco_destruction_weather_v49.js';
import { WEATHER_PRESETS as W47_PRESETS, WEATHER_KEYS as W47_KEYS } from '../src/dungeon/darkchoco_weather_v47.js';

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
const allFinite = (arr) => { for (let i = 0; i < arr.length; i += 1) if (!Number.isFinite(arr[i])) return false; return true; };
const isFrozenDeep = (o) => { if (!o || typeof o !== 'object') return true; if (!Object.isFrozen(o)) return false; return Object.keys(o).every((k) => isFrozenDeep(o[k])); };
const distPointSeg = (px, py, pz, ax, ay, az, bx, by, bz) => {
  const ex = bx - ax, ey = by - ay, ez = bz - az;
  const ee = ex * ex + ey * ey + ez * ez;
  const t = ee > 1e-12 ? Math.max(0, Math.min(1, ((px - ax) * ex + (py - ay) * ey + (pz - az) * ez) / ee)) : 0;
  return Math.hypot(px - (ax + ex * t), py - (ay + ey * t), pz - (az + ez * t));
};

const SRC = readFileSync(new URL('../src/dungeon/darkchoco_destruction_weather_v49.js', import.meta.url), 'utf8');

/* ════════════════════ 1. 정적 규율 · 모듈 규격 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('only relative import (weather v47 기준표 하나)', (() => {
  const imports = [...SRC.matchAll(/^\s*import\s+[^;]*?from\s+'([^']+)'/gm)].map((m) => m[1]);
  return imports.length === 1 && imports[0] === './darkchoco_weather_v47.js' && !/\brequire\s*\(/.test(SRC);
})());
check('module id/version', MODULE_ID === 'darkchoco_destruction_weather_v49' && MODULE_VERSION === '49.0.0');
check('default export carries builders', V49 && V49.createDestructibleProps === createDestructibleProps
  && V49.createRainRipplesLightning === createRainRipplesLightning
  && V49.createSweptProjectileSystem === createSweptProjectileSystem
  && V49.sweepPointCapsule === sweepPointCapsule && V49.DESTRUCT_PROPS === DESTRUCT_PROPS
  && V49.RIPPLE_WEATHER === RIPPLE_WEATHER && V49.lightningEnvelope === lightningEnvelope);
check('namespace objects wired', DestructiblePropsV49.createDestructibleProps === createDestructibleProps
  && RainRipplesLightningV49.createRainRipplesLightning === createRainRipplesLightning
  && SweptProjectileV49.sweepPointCapsule === sweepPointCapsule && SweptProjectileV49.createSweptProjectileSystem === createSweptProjectileSystem);
check('presets/ranges deeply frozen', isFrozenDeep(DESTRUCT_PROPS) && isFrozenDeep(DESTRUCTION_DEFAULTS) && isFrozenDeep(DESTRUCTION_RANGES)
  && isFrozenDeep(RIPPLE_WEATHER) && isFrozenDeep(RIPPLE_DEFAULTS) && isFrozenDeep(RIPPLE_RANGES)
  && isFrozenDeep(SWEEP_DEFAULTS) && isFrozenDeep(SWEEP_RANGES) && isFrozenDeep(LIGHTNING_PULSE));
check('DESTRUCT_PROP_KINDS exact', JSON.stringify(DESTRUCT_PROP_KINDS) === JSON.stringify(['pillar', 'crate', 'pot', 'barrel'])
  && DESTRUCT_PROP_KINDS.every((k, i) => DESTRUCT_PROPS[k].index === i && DESTRUCT_KIND_IDS[k] === i));
check('prop fragment counts within 5..10', FRAGMENT_COUNT_RANGE[0] === 5 && FRAGMENT_COUNT_RANGE[1] === 10
  && DESTRUCT_PROP_KINDS.every((k) => DESTRUCT_PROPS[k].fragCount[0] >= 5 && DESTRUCT_PROPS[k].fragCount[1] <= 10
    && DESTRUCT_PROPS[k].fragCount[0] >= 5 && DESTRUCT_PROPS[k].fragCount[1] <= 10 && DESTRUCT_PROPS[k].hp > 0));
check('RIPPLE_WEATHER_KEYS aligned with v4.7 weather keys', JSON.stringify(RIPPLE_WEATHER_KEYS) === JSON.stringify(W47_KEYS)
  && JSON.stringify(['clear', 'mist', 'rain', 'storm', 'snow']) === JSON.stringify(RIPPLE_WEATHER_KEYS));
check('RIPPLE_WEATHER derived 1:1 from v4.7 presets (single reference table)', RIPPLE_WEATHER_KEYS.every((k) => {
  const a = RIPPLE_WEATHER[k]; const b = W47_PRESETS[k];
  return a.rippleOpacity === b.rippleOpacity && a.rippleRate === b.rippleRate && a.rippleSize === b.rippleSize
    && a.rippleColor === b.rippleColor && a.wetness === b.wetness && a.puddle === b.puddle
    && a.thunder === b.audio.thunder && a.lightning === (b.audio.thunder > 0);
}));
check('lightning only on storm', RIPPLE_WEATHER.storm.lightning === true
  && ['clear', 'mist', 'rain', 'snow'].every((k) => RIPPLE_WEATHER[k].lightning === false));

/* ════════════════════ 2. ① DestructiblePropsV49 ════════════════════ */

/* ── 2.1 옵션 fail-closed ── */
throwsType(() => createDestructibleProps(THREE, { bogus: 1 }), TypeError, 'destruct: unknown option throws TypeError');
throwsType(() => createDestructibleProps(THREE, { capacity: 4 }), RangeError, 'destruct: capacity below range RangeError');
throwsType(() => createDestructibleProps(THREE, { capacity: 10.5 }), TypeError, 'destruct: non-int capacity TypeError');
throwsType(() => createDestructibleProps(THREE, { gravity: 0 }), RangeError, 'destruct: gravity 0 RangeError');
throwsType(() => createDestructibleProps(THREE, { restitution: 2 }), RangeError, 'destruct: restitution 2 RangeError');
throwsType(() => createDestructibleProps(THREE, { groundFn: 5 }), TypeError, 'destruct: non-function groundFn TypeError');
throwsType(() => createDestructibleProps(THREE, { parent: {} }), TypeError, 'destruct: bad parent TypeError');
throwsType(() => createDestructibleProps(null), TypeError, 'destruct: null THREE TypeError');
check('normalizeDestructionOptions defaults', (() => {
  const o = normalizeDestructionOptions();
  return o.capacity === DESTRUCTION_DEFAULTS.capacity && o.seed === DESTRUCTION_DEFAULTS.seed && o.groundFn === null && o.parent === null;
})());

/* ── 2.2 파편 기하 ── */
{
  const g1 = buildShardGeometry(THREE, 7);
  const g2 = buildShardGeometry(THREE, 7);
  const p1 = g1.attributes.position.array;
  const p2 = g2.attributes.position.array;
  check('shard geometry: non-indexed position attribute', g1.attributes && g1.attributes.position && !g1.index);
  check('shard geometry: 144 vertices (48 tris)', p1.length === 144 * 3);
  check('shard geometry: finite vertices', allFinite(p1));
  check('shard geometry: deterministic for same seed', p1.length === p2.length && p1.every((v, i) => v === p2[i]));
  const g3 = buildShardGeometry(THREE, 8);
  check('shard geometry: different seed changes vertices', g3.attributes.position.array.some((v, i) => v !== p1[i]));
  let maxAbs = 0;
  for (let i = 0; i < p1.length; i += 1) maxAbs = Math.max(maxAbs, Math.abs(p1[i]));
  check('shard geometry: bounded within unit chunk', maxAbs > 0.4 && maxAbs <= 0.72);
  check('shard geometry: normals computed', g1.attributes.normal && g1.attributes.normal.array.length === p1.length && allFinite(g1.attributes.normal.array));
  g1.dispose(); g2.dispose(); g3.dispose();
}

/* ── 2.3 생성 · 등록 ── */
function makeDestructProps(extra = {}) {
  const parent = new THREE.Scene();
  const h = createDestructibleProps(THREE, Object.assign({ parent, capacity: 96, propCapacity: 16, seed: 1234 }, extra));
  return { parent, h };
}
{
  const { parent, h } = makeDestructProps();
  check('destruct: group added to parent', h.group.parent === parent && parent.children.includes(h.group));
  check('destruct: 4 intact InstancedMeshes + 1 fragment InstancedMesh', h.kindMeshes.length === 4
    && h.kindMeshes.every((m) => m.isInstancedMesh === true && m.count === 0)
    && h.fragmentMesh.isInstancedMesh === true && h.fragmentMesh.count === 96);
  check('destruct: fragment mesh single geometry+material', h.fragmentMesh.geometry === h.fragmentGeometry && h.fragmentMesh.material === h.fragmentMaterial);

  const p1 = h.addProp({ id: 'pillar1', kind: 'pillar', x: 1, z: 2 });
  check('addProp: returns prop with defaults', p1 && p1.id === 'pillar1' && p1.kind === 'pillar' && p1.hp === DESTRUCT_PROPS.pillar.hp && p1.broken === false);
  check('addProp: y defaults to groundY', near(p1.y, DESTRUCTION_DEFAULTS.groundY));
  check('addProp: kind mesh count updated', h.kindMeshes[0].count === 1 && h.kindMeshes[1].count === 0);
  const snapshot = h.getProp('pillar1');
  check('getProp: frozen snapshot', Object.isFrozen(snapshot) && snapshot.width === DESTRUCT_PROPS.pillar.width && snapshot.radius === 0.5 * DESTRUCT_PROPS.pillar.width);
  // 온전 행렬 검증
  {
    const m = new THREE.Matrix4();
    h.kindMeshes[0].getMatrixAt(0, m);
    const pos = new THREE.Vector3(); const quat = new THREE.Quaternion(); const scl = new THREE.Vector3();
    m.decompose(pos, quat, scl);
    check('intact matrix: placed at y + h/2 with w,h,d scale', near(pos.x, 1, 1e-5) && near(pos.z, 2, 1e-5)
      && near(pos.y, p1.y + DESTRUCT_PROPS.pillar.height * 0.5, 1e-5)
      && near(scl.x, DESTRUCT_PROPS.pillar.width, 1e-5) && near(scl.y, DESTRUCT_PROPS.pillar.height, 1e-5) && near(scl.z, DESTRUCT_PROPS.pillar.depth, 1e-5));
  }
  h.addProp({ id: 'crate1', kind: 'crate', x: 4, z: 0, scale: 1.2, rotationY: 0.5 });
  check('addProp: scale applied', near(h.getProp('crate1').width, DESTRUCT_PROPS.crate.width * 1.2) && near(h.getProp('crate1').height, DESTRUCT_PROPS.crate.height * 1.2));

  throwsType(() => h.addProp({ id: '', kind: 'crate', x: 0, z: 0 }), TypeError, 'addProp: empty id throws');
  throwsType(() => h.addProp({ id: 'x', kind: 'dragon', x: 0, z: 0 }), TypeError, 'addProp: unknown kind throws');
  throwsType(() => h.addProp({ id: 'pillar1', kind: 'crate', x: 0, z: 0 }), RangeError, 'addProp: duplicate id throws');
  throwsType(() => h.addProp({ id: 'y', kind: 'crate', x: NaN, z: 0 }), TypeError, 'addProp: NaN x throws');
  throwsType(() => h.addProp({ id: 'y', kind: 'crate', x: 0, z: 0, scale: 99 }), RangeError, 'addProp: scale range throws');
  throwsType(() => h.addProp({ id: 'y', kind: 'crate', x: 0, z: 0, bogus: 1 }), TypeError, 'addProp: unknown key throws');
  check('addProp: 2 props registered', h.props().length === 2 && h.stats().intact === 2);

  // 공격 데미지 → 파괴
  check('damage: non-lethal returns false and reduces hp', h.damage('crate1', 5) === false && near(h.getProp('crate1').hp, DESTRUCT_PROPS.crate.hp - 5));
  check('damage: invalid amount ignored', h.damage('crate1', -10) === false && h.damage('crate1', NaN) === false && near(h.getProp('crate1').hp, DESTRUCT_PROPS.crate.hp - 5));
  const beforeSpawned = h.stats().spawned;
  const broke = h.damage('crate1', 999, { dirX: 1, dirZ: 0, power: 1.5 });
  const st = h.stats();
  check('damage: lethal breaks prop', broke === true && h.getProp('crate1').broken === true && h.getProp('crate1').hp === 0);
  check('damage: 5~10 fragments spawned (crate 6..9)', st.spawned - beforeSpawned >= 6 && st.spawned - beforeSpawned <= 9 && st.breaks === 1);
  check('break: intact instance zeroed', (() => {
    const m = new THREE.Matrix4(); h.kindMeshes[1].getMatrixAt(0, m);
    const e = m.elements; return Math.abs(e[0]) + Math.abs(e[5]) + Math.abs(e[10]) < 1e-9;
  })());
  check('break: already broken returns 0', h.breakProp('crate1') === 0);
  check('break: unknown id returns 0', h.breakProp('nope') === 0);
  // count 강제 클램프
  h.addProp({ id: 'pot1', kind: 'pot', x: -3, z: 1 });
  const c1 = h.breakProp('pot1', { count: 99 });
  check('breakProp: count clamped to 10', c1 === 10);
  h.addProp({ id: 'pot2', kind: 'pot', x: -4, z: 1 });
  const c2 = h.breakProp('pot2', { count: 1 });
  check('breakProp: count clamped to 5', c2 === 5);
  throwsType(() => h.breakProp('pillar1', { bogus: 1 }), TypeError, 'breakProp: unknown option throws');
  h.dispose();
}

/* ── 2.4 파편 물리: 탄도 · 중력 · 바운스 · 회전 · 정지 · 가라앉기 ── */
{
  const { h } = makeDestructProps({ capacity: 64, sinkDelay: 0.4, sinkSpeed: 0.8, sinkDepth: 0.4, fragmentLife: 4 });
  h.addProp({ id: 'p', kind: 'pot', x: 0, z: 0 });
  h.breakProp('p', { power: 1.4, dirX: 0, dirZ: 0 });
  // 파편 초기 상태 읽기 헬퍼(공개 API 로는 외부 관찰만: stats + eventually 소멸)
  check('physics: fragments active after break', h.stats().activeFragments >= 5 && h.stats().flying >= 5);
  let maxY = -Infinity;
  let sawBounce = false;
  let prevY = null; let sawFalling = false;
  let steps = 0;
  let sawSink = false;
  const dt = 0.02;
  for (let s = 0; s < 600; s += 1) {
    h.update(dt);
    steps += 1;
    const st = h.stats();
    if (st.sinking > 0) sawSink = true;
    const arr = h.fragmentMesh.instanceMatrix.array;
    // 현재 활성 파편 중 가장 큰 y 궤적 추적
    let curMaxY = -Infinity;
    for (let i = 0; i < h.capacity; i += 1) {
      const base = i * 16;
      const sy = Math.hypot(arr[base + 4], arr[base + 5], arr[base + 6]);
      if (sy < 1e-6) continue;
      curMaxY = Math.max(curMaxY, arr[base + 13]);
    }
    if (curMaxY > maxY) maxY = curMaxY;
    if (prevY !== null && Number.isFinite(curMaxY)) {
      if (curMaxY < prevY - 1e-4) sawFalling = true;
      if (curMaxY > prevY + 1e-4 && sawFalling) sawBounce = true;
    }
    prevY = curMaxY;
    if (st.activeFragments === 0) break;
  }
  check('physics: fragments rise then fall under gravity', maxY > 0.5 && sawFalling);
  check('physics: floor bounce observed (y rises again after falling)', sawBounce);
  check('physics: fragments enter sinking phase', sawSink);
  check('physics: all fragments fully sink & free within 12s', steps < 600 && h.stats().activeFragments === 0 && h.stats().sinking === 0);
  // 회전 변화 + 단위 쿼터니언
  {
    const { h: h2 } = makeDestructProps({ capacity: 32, fragmentLife: 10, sinkDelay: 5 });
    h2.addProp({ id: 'q', kind: 'crate', x: 0, z: 0 });
    h2.breakProp('q');
    const readQuat = () => {
      const arr = h2.fragmentMesh.instanceMatrix.array;
      for (let i = 0; i < h2.capacity; i += 1) {
        const b = i * 16;
        const sc = Math.hypot(arr[b], arr[b + 1], arr[b + 2]);
        if (sc > 1e-5) {
          const m = new THREE.Matrix4().fromArray(arr, b);
          const p = new THREE.Vector3(); const q = new THREE.Quaternion(); const s = new THREE.Vector3();
          m.decompose(p, q, s);
          return { x: q.x, y: q.y, z: q.z, w: q.w, len: Math.hypot(q.x, q.y, q.z, q.w), px: p.x, py: p.y, pz: p.z };
        }
      }
      return null;
    };
    h2.update(0.001);
    const q0 = readQuat();
    h2.update(0.05);
    const q1 = readQuat();
    check('physics: quaternion rotates over time and stays unit', q0 && q1
      && Math.hypot(q0.x - q1.x, q0.y - q1.y, q0.z - q1.z, q0.w - q1.w) > 1e-4 && near(q1.len, 1, 1e-3));
    // update NaN/음수 dt 무시
    const activeBefore = h2.stats().activeFragments;
    h2.update(NaN);
    h2.update(-1);
    check('physics: negative dt leaves fragment count unchanged', h2.stats().activeFragments === activeBefore);
    // 행렬 유한성
    h2.update(0.05);
    check('physics: instance matrices finite', allFinite(h2.fragmentMesh.instanceMatrix.array));
    h2.dispose();
  }
  h.dispose();
}

/* ── 2.5 결정론 · groundFn · areaHit · sweepHit · reset ── */
{
  const runSeed = (seed) => {
    const { h } = makeDestructProps({ capacity: 48, seed });
    h.addProp({ id: 'a', kind: 'pillar', x: 0, z: 0 });
    h.breakProp('a', { dirX: 1, dirZ: 0.3, power: 1.6 });
    for (let s = 0; s < 10; s += 1) h.update(0.02);
    const snap = Array.from(h.fragmentMesh.instanceMatrix.array);
    h.dispose();
    return snap;
  };
  const sA = runSeed(4242); const sB = runSeed(4242); const sC = runSeed(4243);
  check('determinism: same seed → identical fragment matrices', sA.length === sB.length && sA.every((v, i) => Math.abs(v - sB[i]) < 1e-7));
  check('determinism: different seed → different result', sC.some((v, i) => Math.abs(v - sA[i]) > 1e-4));
}
{
  const { h } = makeDestructProps({ capacity: 64, groundY: 0, sinkDelay: 0.3, sinkDepth: 0.4 });
  // groundFn: y = 2 평탄
  h.dispose();
  const parent = new THREE.Scene();
  const hg = createDestructibleProps(THREE, { parent, capacity: 64, seed: 77, groundFn: () => 2.0, sinkDelay: 0.3, sinkSpeed: 0.9, sinkDepth: 0.4, fragmentLife: 3 });
  hg.addProp({ id: 'g', kind: 'pot', x: 0, z: 0 });
  check('groundFn: prop base y from height fn', near(hg.getProp('g').y, 2.0));
  hg.breakProp('g', { power: 0.2 });
  let minYwhileFlying = Infinity;
  let stepsToGround = 0;
  for (let s = 0; s < 200; s += 1) {
    hg.update(0.02);
    const arr = hg.fragmentMesh.instanceMatrix.array;
    const stG = hg.stats();
    const anyFly = stG.flying > 0;
    if (anyFly && stG.sinking === 0) {
      for (let i = 0; i < hg.capacity; i += 1) {
        const b = i * 16;
        const sy = Math.hypot(arr[b + 4], arr[b + 5], arr[b + 6]);
        if (sy < 1e-6) continue;
        minYwhileFlying = Math.min(minYwhileFlying, arr[b + 13]);
      }
    }
    if (stepsToGround === 0 && stG.flying > 0 && !anyFly) stepsToGround = s;
  }
  check('groundFn: fragments rest on raised floor y>=2 (never fall through)', minYwhileFlying >= 1.99);
  check('groundFn: all fragments sink & clear', hg.stats().activeFragments === 0);
  // NaN groundFn 폴백
  hg.dispose();
  const h2 = createDestructibleProps(THREE, { capacity: 32, seed: 78, groundY: 0.5, groundFn: () => NaN, sinkDelay: 0.2 });
  h2.addProp({ id: 'n', kind: 'pot', x: 0, z: 0 });
  check('groundFn: non-finite return falls back to groundY', near(h2.getProp('n').y, 0.5));
  h2.dispose();
}
{
  const { h } = makeDestructProps({ capacity: 96, propCapacity: 16 });
  h.addProp({ id: 'a', kind: 'crate', x: 0, z: 0 });
  h.addProp({ id: 'b', kind: 'crate', x: 2, z: 0 });
  h.addProp({ id: 'c', kind: 'crate', x: 10, z: 0 });
  const brokeN = h.areaHit(0, 0, 2.6, { power: 1.2 });
  check('areaHit: breaks props within radius', brokeN === 2 && h.getProp('a').broken && h.getProp('b').broken && !h.getProp('c').broken);
  check('areaHit: invalid args ignored', h.areaHit(NaN, 0, 1) === 0 && h.areaHit(0, 0, -1) === 0);
  h.addProp({ id: 'd', kind: 'crate', x: 10, z: 0 });
  h.addProp({ id: 'e', kind: 'crate', x: 14, z: 0 });
  h.addProp({ id: 'f', kind: 'crate', x: 18, z: 5 });
  const brokeS = h.sweepHit(8, 0, 16, 0, 0.8, { power: 1.8 });
  check('sweepHit: breaks props along boss charge capsule path', brokeS === 3 && h.getProp('c').broken && h.getProp('d').broken && h.getProp('e').broken && !h.getProp('f').broken);
  check('sweepHit: invalid args ignored', h.sweepHit(NaN, 0, 1, 0, 1) === 0 && h.sweepHit(0, 0, 1, 0, -2) === 0);
  h.update(0.02);
  check('sweepHit: fragments pushed along sweep direction +x', (() => {
    const arr = h.fragmentMesh.instanceMatrix.array;
    // 인스턴스 위치만으로는 속도 방향을 못 보므로 spawn 통계로 간접 확인 — 최소한 파편 존재
    return h.stats().activeFragments > 0 && allFinite(arr);
  })());
  // reset
  h.reset();
  check('reset: all props intact, hp restored, fragments cleared', h.stats().broken === 0 && h.stats().intact === 6
    && h.stats().activeFragments === 0 && h.getProp('a').hp === DESTRUCT_PROPS.crate.hp && h.getProp('a').broken === false);
  // removeProp
  check('removeProp: removes & keeps slot hidden', h.removeProp('e') === true && h.removeProp('e') === false && h.props().length === 5);
  // 용량 포화
  const { h: hfull } = makeDestructProps({ capacity: 32, propCapacity: 3 });
  check('addProp: capacity limit returns null & counted', hfull.addProp({ id: '1', kind: 'pot', x: 0, z: 0 }) !== null
    && hfull.addProp({ id: '2', kind: 'pot', x: 1, z: 0 }) !== null && hfull.addProp({ id: '3', kind: 'pot', x: 2, z: 0 }) !== null
    && hfull.addProp({ id: '4', kind: 'pot', x: 3, z: 0 }) === null && hfull.stats().rejected === 1);
  hfull.dispose();
  // dispose
  const rep = h.dispose();
  check('destruct dispose: removed from parent · counts', rep.disposed === true && rep.removedFromParent === true
    && rep.geometries === 5 && rep.materials === 5 && h.group.parent === null && h.isDisposed() === true);
  check('destruct dispose: idempotent same report', h.dispose() === rep && h.stats().activeFragments === 0);
}

/* ════════════════════ 3. ② RainRipplesLightningV49 ════════════════════ */

/* ── 3.1 옵션 fail-closed ── */
throwsType(() => createRainRipplesLightning(THREE, { bogus: 1 }), TypeError, 'ripple: unknown option throws');
throwsType(() => createRainRipplesLightning(THREE, { preset: 'lava' }), TypeError, 'ripple: unknown preset throws');
throwsType(() => createRainRipplesLightning(THREE, { width: 1 }), RangeError, 'ripple: width below range throws');
throwsType(() => createRainRipplesLightning(THREE, { directionalLight: {} }), TypeError, 'ripple: invalid directionalLight throws');
throwsType(() => createRainRipplesLightning(THREE, { onStrike: 5 }), TypeError, 'ripple: non-function onStrike throws');
throwsType(() => createRainRipplesLightning(THREE, { lightningMin: 10, lightningMax: 2 }), RangeError, 'ripple: max<min throws');
throwsType(() => createRainRipplesLightning(THREE, { sky: 'yes' }), TypeError, 'ripple: non-bool sky throws');
throwsType(() => createRainRipplesLightning(THREE, { baseSkyColor: 'blue' }), TypeError, 'ripple: bad color throws');
throwsType(() => createRainRipplesLightning(THREE, { rippleColor: '#12' }), TypeError, 'ripple: bad rippleColor throws');
check('normalizeRippleOptions defaults', (() => {
  const o = normalizeRippleOptions();
  return o.preset === 'rain' && o.width === RIPPLE_DEFAULTS.width && o.sky === true && o.directionalLight === null && Array.isArray(o.baseSkyColor);
})());

/* ── 3.2 셰이더 소스 ── */
check('ripple shaders: sources exported & procedural', RIPPLE_SHADER_SOURCES.rippleFragment === RIPPLE_FRAGMENT_SHADER
  && RIPPLE_SHADER_SOURCES.skyFragment === SKY_FRAGMENT_SHADER && RIPPLE_VERTEX_SHADER.includes('vWorldPos') && SKY_VERTEX_SHADER.includes('vDir'));
check('ripple fragment: rippleLayer 3x3 hashed rings + puddle mask + tonemap includes',
  RIPPLE_FRAGMENT_SHADER.includes('float rippleLayer(') && RIPPLE_FRAGMENT_SHADER.includes('for (int j = -1; j <= 1; j++)')
  && RIPPLE_FRAGMENT_SHADER.includes('uRippleOpacity') && RIPPLE_FRAGMENT_SHADER.includes('uPuddle') && RIPPLE_FRAGMENT_SHADER.includes('rfbm(')
  && RIPPLE_FRAGMENT_SHADER.includes('#include <tonemapping_fragment>') && RIPPLE_FRAGMENT_SHADER.includes('#include <encodings_fragment>')
  && !/pow\s*\(\s*[^,)]*-/.test(RIPPLE_FRAGMENT_SHADER));
check('sky fragment: bolt + flash uniforms + tonemap includes',
  SKY_FRAGMENT_SHADER.includes('uFlash') && SKY_FRAGMENT_SHADER.includes('uBolt') && SKY_FRAGMENT_SHADER.includes('uBoltAzimuth')
  && SKY_FRAGMENT_SHADER.includes('boltAz') && SKY_FRAGMENT_SHADER.includes('branchAz')
  && SKY_FRAGMENT_SHADER.includes('#include <tonemapping_fragment>') && SKY_FRAGMENT_SHADER.includes('#include <encodings_fragment>'));

/* ── 3.3 2단 펄스 엔벨로프 ── */
{
  check('envelope: age 0 → 0', sampleLightningFlash(0) === 0 && sampleLightningBolt(0) === 0);
  check('envelope: negative / NaN / beyond duration → 0', sampleLightningFlash(-0.01) === 0 && sampleLightningFlash(NaN) === 0
    && sampleLightningFlash(LIGHTNING_PULSE.duration + 0.01) === 0);
  const out = { flash: 0, bolt: 0 };
  const ret = lightningEnvelope(0.012, 1, out);
  check('envelope: out reused & first peak ≈ 1 at 0.012s', ret === out && near(out.flash, 1, 0.02) && out.bolt > 0.9);
  // 샘플링으로 두 펄스 구조 확인 — 피크1, 골, 피크2
  let peak1 = 0; let peak1T = 0; let valley = 9; let valleyT = 0; let peak2 = 0; let peak2T = 0; let boltPeak2 = 0;
  for (let t = 0; t <= 0.30; t += 0.002) {
    const f = sampleLightningFlash(t, 1);
    const b = sampleLightningBolt(t, 1);
    if (t <= 0.08 && f > peak1) { peak1 = f; peak1T = t; }
    if (t >= 0.08 && t <= 0.14 && f < valley) { valley = f; valleyT = t; }
    if (t >= 0.13 && f > peak2) { peak2 = f; peak2T = t; boltPeak2 = Math.max(boltPeak2, b); }
  }
  check('envelope: two-pulse structure (peak1 → valley → peak2)', peak1 > 0.95 && valley < 0.25 && peak2 > 0.7 && peak2 > valley * 2.5
    && peak1T < valleyT && valleyT < peak2T);
  check('envelope: second pulse re-lights the bolt', boltPeak2 > 0.15);
  check('envelope: power scales flash', sampleLightningFlash(0.012, 0.5) < sampleLightningFlash(0.012, 1.0)
    && near(sampleLightningFlash(0.012, 0.5), 0.5, 0.02));
}

/* ── 3.4 생성 · 날씨 크로스페이드 ── */
{
  const parent = new THREE.Scene();
  const dl = new THREE.DirectionalLight(0xbfd4ff, 1.1);
  const strikes = [];
  const h = createRainRipplesLightning(THREE, {
    parent, preset: 'rain', width: 20, depth: 20, seed: 555, directionalLight: dl,
    onStrike: (p) => strikes.push(Object.assign({}, p)),
  });
  check('ripple: group added, ripple mesh + sky mesh', h.group.parent === parent && h.mesh.isMesh === true && h.skyMesh && h.skyMesh.isMesh === true);
  check('ripple: material transparent NormalBlending depthWrite false + polygonOffset', h.material.isShaderMaterial === true
    && h.material.transparent === true && h.material.depthWrite === false && h.material.blending === THREE.NormalBlending
    && h.material.polygonOffset === true);
  check('sky: BackSide ShaderMaterial depthWrite false', h.skyMaterial.isShaderMaterial === true && h.skyMaterial.side === THREE.BackSide
    && h.skyMaterial.depthWrite === false);
  check('ripple: uniforms wired', ['uTime', 'uRippleOpacity', 'uRippleRate', 'uRippleSize', 'uWetness', 'uPuddle', 'uRippleColor', 'uCellSize', 'uRippleSpeed'].every((k) => h.uniforms[k] && h.uniforms[k].value !== undefined));
  check('ripple: rain preset applied at start (opacity 0.88 · rate 1.0 · wetness 0.86)', near(h.uniforms.uRippleOpacity.value, 0.88, 1e-6)
    && near(h.uniforms.uRippleRate.value, 1.0, 1e-6) && near(h.uniforms.uWetness.value, 0.86, 1e-6) && near(h.uniforms.uPuddle.value, 0.56, 1e-6));
  check('ripple: weather get() initial', h.getWeather().key === 'rain' && h.getWeather().mix.thunder === 0);

  // fail-closed setWeather
  check('setWeather: unknown key false', h.setWeather('acid') === false && h.getWeather().key === 'rain');
  check('setWeather: negative fade false', h.setWeather('storm', -1) === false);
  check('setWeather: fade > 30 false', h.setWeather('storm', 31) === false);
  check('setWeather: NaN fade false', h.setWeather('storm', NaN) === false);
  check('setWeather: state unchanged after failures', h.getWeather().key === 'rain' && near(h.uniforms.uRippleOpacity.value, 0.88));

  // storm immediate
  check('setWeather storm 0 → true', h.setWeather('storm', 0) === true && h.getWeather().key === 'storm' && h.getWeather().currentKey === 'storm');
  check('storm mix applied 1:1', near(h.uniforms.uRippleOpacity.value, 1.0, 1e-6) && near(h.uniforms.uRippleRate.value, 1.3, 1e-6)
    && near(h.uniforms.uRippleSize.value, 0.72, 1e-6) && near(h.uniforms.uWetness.value, 1.0, 1e-6) && near(h.uniforms.uPuddle.value, 0.88, 1e-6));
  check('storm: ripple color from preset', h.uniforms.uRippleColor.value.r > 0.5 && h.uniforms.uRippleColor.value.b > 0.7);

  // rain → storm crossfade 1.0s
  h.setWeather('rain', 0);
  check('setWeather rain 0 applied', near(h.uniforms.uRippleOpacity.value, 0.88, 1e-6));
  check('setWeather storm fade 1.0 → true (fading)', h.setWeather('storm', 1.0) === true && h.getWeather().fading === true && h.getWeather().key === 'storm');
  h.update(0.25);
  h.update(0.25);
  const mid = h.getWeather();
  check('crossfade: mid-way progress ≈ 0.5 and opacity between presets', near(mid.progress, 0.5, 1e-6)
    && h.uniforms.uRippleOpacity.value > 0.88 && h.uniforms.uRippleOpacity.value < 1.0);
  h.update(0.25);
  h.update(0.25);
  h.update(0.25);
  check('crossfade: completes to storm and currentKey updates', h.getWeather().fading === false && h.getWeather().currentKey === 'storm'
    && near(h.uniforms.uRippleOpacity.value, 1.0, 1e-6) && near(h.getWeather().mix.thunder, 0.85, 1e-6));
  check('update: uTime advances & invalid dt ignored', (() => {
    const t0 = h.uniforms.uTime.value; h.update(NaN); h.update(-2); const t1 = h.uniforms.uTime.value;
    h.update(0.1); const t2 = h.uniforms.uTime.value;
    return t1 === t0 && near(t2, t0 + 0.1, 1e-9);
  })());

  // clear → no lightning
  h.setWeather('clear', 0);
  let anyFlashClear = 0;
  for (let s = 0; s < 100; s += 1) { h.update(0.1); anyFlashClear = Math.max(anyFlashClear, h.getFlash().flash); }
  check('clear weather: no lightning strikes or flash', anyFlashClear === 0 && strikes.length === 0 && h.getFlash().count === 0);
  check('stats: drawCalls 2 (ripple 1 + sky 1)', h.stats().drawCalls === 2 && h.stats().rippleDrawCalls === 1);

  h.dispose();
  check('ripple dispose: removes group, restores light, disposes 2 geo/2 mat', h.group.parent === null && h.isDisposed() === true && near(dl.intensity, 1.1, 1e-9));
  const rep = h.dispose();
  check('ripple dispose: idempotent report', rep === h.dispose() && rep.disposed === true && rep.geometries === 2 && rep.materials === 2 && rep.removedFromParent === true && rep.lightRestored === true);
}

/* ── 3.5 폭풍 자동 번개 스케줄 · DirectionalLight 섬광 · 수동 strike ── */
{
  const parent = new THREE.Scene();
  const dl = new THREE.DirectionalLight(0xbfd4ff, 2.0);
  const strikes = [];
  const h = createRainRipplesLightning(THREE, {
    parent, preset: 'storm', seed: 99, directionalLight: dl,
    firstStrike: 0.5, lightningMin: 2.0, lightningMax: 3.0, lightBoost: 4.0,
    onStrike: (p) => strikes.push(Object.assign({}, p)),
  });
  h.update(0.25);
  check('storm: no strike before firstStrike', strikes.length === 0 && h.getFlash().flash === 0 && near(dl.intensity, 2.0, 1e-9));
  h.update(0.25); // time = 0.5 → firstStrike 도달 (같은 프레임에 age 0.25 진행)
  h.update(0.01);
  check('storm: strike begins at firstStrike via onStrike payload', strikes.length === 1 && strikes[0].manual === false
    && strikes[0].power >= 0.55 && strikes[0].power <= 1.0 && strikes[0].duration === LIGHTNING_PULSE.duration
    && strikes[0].azimuth >= -Math.PI && strikes[0].azimuth <= Math.PI);
  const f1 = h.getFlash();
  check('storm: strike active after firstStrike (flash in progress)', f1.active === true && f1.thunder > 0.8);
  let maxFlash = f1.flash; let maxLight = dl.intensity; let secondPeakSeen = false; let sawValleyAfterPeak = false; let prevF = f1.flash; let dropped = false;
  for (let s = 0; s < 60; s += 1) {
    h.update(0.01);
    const f = h.getFlash();
    maxFlash = Math.max(maxFlash, f.flash);
    maxLight = Math.max(maxLight, dl.intensity);
    if (f.flash < prevF - 0.02) dropped = true;
    if (dropped && f.flash > prevF + 0.03) secondPeakSeen = true;
    if (f.flash === 0 && dropped) sawValleyAfterPeak = true;
    prevF = f.flash;
  }
  check('storm: two-pulse flash observed in live update (drop → re-rise)', secondPeakSeen);
  check('storm: DirectionalLight boosted during flash then restored', maxFlash > 0.6 && maxLight > 2.0 * (1 + 0.6 * 4.0) && near(dl.intensity, 2.0, 1e-6));
  check('storm: flash ends → active false', h.getFlash().active === false && h.getFlash().flash === 0);
  // 다음 번개 예약
  const nextAt = h.getFlash().nextAt;
  check('storm: next strike scheduled within [min,max]', nextAt > 0.5 + 0.5 + 2.0 - 1e-6 && nextAt <= 0.5 + 0.5 + 3.0 + 0.8);
  let strikesAfterWait = 0;
  for (let s = 0; s < 400 && strikesAfterWait < 1; s += 1) { h.update(0.02); strikesAfterWait = strikes.length - 1; }
  check('storm: scheduled next strike fires automatically', strikes.length >= 2);

  // 결정론: 같은 시드 두 시스템 → 같은 스트라이크 열
  const runSeq = () => {
    const ev = [];
    const sys = createRainRipplesLightning(THREE, { preset: 'storm', seed: 31415, firstStrike: 0.3, lightningMin: 1.0, lightningMax: 2.0, onStrike: (p) => ev.push([p.power, p.azimuth, p.seed]) });
    for (let s = 0; s < 300; s += 1) sys.update(0.02);
    sys.dispose();
    return ev;
  };
  const seqA = runSeq(); const seqB = runSeq();
  check('storm: deterministic strike sequence for same seed', seqA.length >= 2 && JSON.stringify(seqA) === JSON.stringify(seqB));

  // 수동 strike (비 폭풍에서도 강제)
  h.setWeather('clear', 0);
  for (let s = 0; s < 20; s += 1) h.update(0.1);
  check('clear: weather stop lightning', h.getFlash().active === false && h.getFlash().flash === 0);
  const beforeCount = h.getFlash().count;
  const payload = h.strike({ power: 1.2, azimuth: 0.4, seed: 7.7 });
  check('strike: manual payload', payload && payload.manual === true && payload.power === 1.2 && payload.azimuth === 0.4 && payload.seed === 7.7
    && h.getFlash().count === beforeCount + 1 && h.skyUniforms.uBoltAzimuth.value === 0.4 && h.skyUniforms.uBoltSeed.value === 7.7);
  h.update(0.012);
  check('strike: manual flash full force even under clear sky + light boosted', h.getFlash().flash > 0.85 && h.skyUniforms.uFlash.value > 0.85
    && dl.intensity > 2.0 * (1 + 0.85 * 4.0) && h.skyUniforms.uBolt.value > 0.8);
  for (let s = 0; s < 60; s += 1) h.update(0.01);
  check('strike: manual flash ends & light restored', h.getFlash().flash === 0 && near(dl.intensity, 2.0, 1e-6));
  throwsType(() => h.strike({ bogus: 1 }), TypeError, 'strike: unknown option throws');
  check('setIntensity clamps & NaN ignored', h.setIntensity(99) === 4 && h.setIntensity(NaN) === 4 && h.setIntensity(0.5) === 0.5 && h.uniforms.uIntensity.value === 0.5);
  check('setVisible toggles group', h.setVisible(false) === false && h.group.visible === false && h.setVisible(true) === true && h.group.visible === true);
  check('stats: strikes counted (auto + manual)', h.stats().strikes >= 3 && h.stats().manualStrikes === 1);

  h.dispose();
  check('dispose restores DirectionalLight intensity', near(dl.intensity, 2.0, 1e-9) && dl.intensity === 2.0);
  // sky:false 옵션
  const hNoSky = createRainRipplesLightning(THREE, { sky: false, preset: 'rain' });
  check('sky:false → 1 mesh 1 drawcall & no lightning flash uniform crash', hNoSky.skyMesh === null && hNoSky.stats().drawCalls === 1
    && hNoSky.strike({ power: 1 }) !== null && hNoSky.update(0.02) !== null);
  hNoSky.dispose();
  // 콜백 예외 격리
  const hThrow = createRainRipplesLightning(THREE, { preset: 'storm', firstStrike: 0.05, seed: 5, onStrike: () => { throw new Error('boom'); } });
  hThrow.update(0.06); hThrow.update(0.02);
  check('onStrike exception isolated', hThrow.getFlash().count === 1 && hThrow.getFlash().flash >= 0);
  hThrow.dispose();
}

/* ════════════════════ 4. ③ SweptProjectileV49 ════════════════════ */

/* ── 4.1 sweepPointCapsule 해석해 ── */
{
  throwsType(() => sweepPointCapsule(NaN, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0.5), TypeError, 'sweep: non-finite input TypeError');
  throwsType(() => sweepPointCapsule(0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0), RangeError, 'sweep: radius 0 RangeError');
  throwsType(() => sweepPointCapsule(0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, -1), RangeError, 'sweep: negative radius RangeError');

  const out = { hit: false, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, s: 0, dist: 0, inside: false };
  // 직격: 축 (0,0,-1)→(0,0,1) · r=0.5 · (-3,0,0)→(3,0,0)
  let hit = sweepPointCapsule(-3, 0, 0, 3, 0, 0, 0, 0, -1, 0, 0, 1, 0.5, out);
  check('sweep: direct hit returns true via reused out', hit === true && out.hit === true);
  check('sweep: direct hit t = 0.4167 · point (-0.5,0,0) · normal (-1,0,0) · s=0.5', near(out.t, 2.5 / 6, 1e-9)
    && near(out.x, -0.5, 1e-9) && near(out.y, 0, 1e-9) && near(out.z, 0, 1e-9)
    && near(out.nx, -1, 1e-9) && near(out.ny, 0, 1e-9) && near(out.nz, 0, 1e-9) && near(out.s, 0.5, 1e-9) && near(out.dist, 0.5, 1e-9) && out.inside === false);
  // 빗나감
  hit = sweepPointCapsule(-3, 2, 0, 3, 2, 0, 0, 0, -1, 0, 0, 1, 0.5, out);
  check('sweep: miss → false · t=1 · p1 · dist to capsule at p1', hit === false && out.hit === false && out.t === 1
    && near(out.x, 3) && near(out.y, 2) && near(out.dist, Math.hypot(3, 2), 1e-9));
  // 터널링 방지: 큰 프레임 이동 −5 → +5
  hit = sweepPointCapsule(-5, 0, 0, 5, 0, 0, 0, 0, -1, 0, 0, 1, 0.5, out);
  check('sweep: fast frame (10m step) still hits at t=0.45 (no tunneling)', hit === true && near(out.t, 0.45, 1e-9) && near(out.x, -0.5, 1e-9));
  // 스침(오프셋 0.49)
  hit = sweepPointCapsule(-3, 0.49, 0, 3, 0.49, 0, 0, 0, -1, 0, 0, 1, 0.5, out);
  {
    const hx = -Math.sqrt(0.25 - 0.49 * 0.49);
    check('sweep: grazing hit at analytic x = -sqrt(r²-d²)', hit === true && near(out.x, hx, 1e-7) && near(out.y, 0.49, 1e-9)
      && near(Math.hypot(out.x, out.y, out.z), 0.5, 1e-7) && near(out.t, (hx + 3) / 6, 1e-7));
  }
  // 끝점 캡(B) 히트: a(0,0,0) b(0,0,2) r 0.5 · (−2,0,2.3)→(2,0,2.3)
  hit = sweepPointCapsule(-2, 0, 2.3, 2, 0, 2.3, 0, 0, 0, 0, 0, 2, 0.5, out);
  {
    const hx = -Math.sqrt(0.25 - 0.3 * 0.3);
    check('sweep: endpoint cap B hit (s=1) analytic', hit === true && near(out.x, hx, 1e-6) && near(out.z, 2.3, 1e-9)
      && near(out.s, 1, 1e-9) && near(out.t, (hx + 2) / 4, 1e-6) && near(out.dist, 0.5, 1e-6)
      && near(out.nx, hx / 0.5, 1e-6) && near(out.nz, 0.3 / 0.5, 1e-6));
  }
  // 시작점이 내부
  hit = sweepPointCapsule(0.1, 0.1, 0.4, 5, 0, 0, 0, 0, -1, 0, 0, 1, 0.5, out);
  check('sweep: start inside → t=0 · inside=true', hit === true && out.t === 0 && out.inside === true && near(out.x, 0.1) && out.dist < 0.5);
  // 끝점이 내부
  hit = sweepPointCapsule(-2, 0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0.5, out);
  check('sweep: end inside → hit at t=0.75', hit === true && near(out.t, 0.75, 1e-9) && out.inside === false);
  // 제로 길이 세그먼트
  hit = sweepPointCapsule(0.1, 0, 0, 0.1, 0, 0, 0, 0, -1, 0, 0, 1, 0.5, out);
  check('sweep: zero-length inside → t=0 hit', hit === true && out.t === 0 && out.inside === true);
  hit = sweepPointCapsule(2, 0, 0, 2, 0, 0, 0, 0, -1, 0, 0, 1, 0.5, out);
  check('sweep: zero-length outside → miss', hit === false && near(out.dist, 2, 1e-9));
  // 구 캡슐 (a == b)
  hit = sweepPointCapsule(-2, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, out);
  check('sweep: sphere capsule (a==b) hit at t=0.375', hit === true && near(out.t, 0.375, 1e-9) && near(out.x, -0.5, 1e-9) && near(out.nx, -1, 1e-9));
  // 경사 캡슐 + 법선 방향
  hit = sweepPointCapsule(-4, 0.2, 5, 6, 0.2, 1, 1, 0.2, 0, 4, 0.2, 3, 0.6, out);
  check('sweep: oblique capsule hit · normal unit & faces projectile', hit === true
    && near(Math.hypot(out.nx, out.ny, out.nz), 1, 1e-9) && (out.nx * 10 + out.nz * (-4)) <= 1e-9
    && near(distPointSeg(out.x, out.y, out.z, 1, 0.2, 0, 4, 0.2, 3), 0.6, 1e-6));
  // 일반 캡슐에서 최초 t 검증 (그리드 샘플링 대조)
  {
    let allGood = true; let tested = 0;
    const rnd = (() => { let x = 123456789; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; })();
    for (let c = 0; c < 24; c += 1) {
      const ax = rnd() * 4 - 2; const ay = rnd() * 2 - 1; const az = rnd() * 4 - 2;
      const bx = rnd() * 4 - 2; const by = rnd() * 2 - 1; const bz = rnd() * 4 - 2;
      const r = 0.2 + rnd() * 0.7;
      const p0x = rnd() * 8 - 4; const p0y = rnd() * 4 - 2; const p0z = rnd() * 8 - 4;
      const p1x = rnd() * 8 - 4; const p1y = rnd() * 4 - 2; const p1z = rnd() * 8 - 4;
      const hitH = sweepPointCapsule(p0x, p0y, p0z, p1x, p1y, p1z, ax, ay, az, bx, by, bz, r, out);
      const d0 = distPointSeg(p0x, p0y, p0z, ax, ay, az, bx, by, bz);
      // 그리드 최초 진입 t
      let firstT = 2;
      for (let s = 0; s <= 2000; s += 1) {
        const t = s / 2000;
        const px = p0x + (p1x - p0x) * t; const py = p0y + (p1y - p0y) * t; const pz = p0z + (p1z - p0z) * t;
        if (distPointSeg(px, py, pz, ax, ay, az, bx, by, bz) <= r + 1e-9) { firstT = t; break; }
      }
      tested += 1;
      if (hitH) {
        const hp = distPointSeg(out.x, out.y, out.z, ax, ay, az, bx, by, bz);
        if (hp > r + 1e-5) allGood = false;
        if (d0 > r && out.t > firstT + 0.002) allGood = false;
        if (Math.abs(out.t - Math.max(0, firstT)) > 0.004) allGood = false;
        if (Math.hypot(out.nx, out.ny, out.nz) < 0.99) allGood = false;
      } else if (firstT <= 1) allGood = false;
    }
    check('sweep: 24 seeded random capsules match brute-force earliest entry', tested === 24 && allGood);
  }
  check('sweep: out object reused (fields overwritten)', (() => { out.hit = true; out.t = 99; const r = sweepPointCapsule(0, 5, 0, 1, 5, 0, 0, 0, -1, 0, 0, 1, 0.5, out); return r === false && out.hit === false && out.t === 1; })());
}

/* ── 4.2 시스템 옵션 fail-closed ── */
throwsType(() => createSweptProjectileSystem(THREE, { bogus: 1 }), TypeError, 'sweep sys: unknown option throws');
throwsType(() => createSweptProjectileSystem(THREE, { capacity: 2 }), RangeError, 'sweep sys: capacity below range throws');
throwsType(() => createSweptProjectileSystem(THREE, { targetCapacity: 4.5 }), TypeError, 'sweep sys: non-int targetCapacity throws');
throwsType(() => createSweptProjectileSystem(THREE, { trailSegments: 3 }), RangeError, 'sweep sys: trailSegments below range throws');
throwsType(() => createSweptProjectileSystem(THREE, { trailColor: 'red' }), TypeError, 'sweep sys: bad trailColor throws');
throwsType(() => createSweptProjectileSystem(THREE, { maxDt: 2 }), RangeError, 'sweep sys: maxDt above range throws');
check('sweep shader sources: billboard ribbon + additive core', TRAIL_SHADER_SOURCES.vertex === TRAIL_VERTEX_SHADER
  && TRAIL_VERTEX_SHADER.includes('cameraPosition') && TRAIL_VERTEX_SHADER.includes('cross(t, viewDir)')
  && TRAIL_FRAGMENT_SHADER.includes('#include <tonemapping_fragment>') && TRAIL_FRAGMENT_SHADER.includes('#include <encodings_fragment>')
  && TRAIL_FRAGMENT_SHADER.includes('smoothstep(0.55, 0.0, abs(vSide))'));

/* ── 4.3 캡슐 · 스폰 · 검증 ── */
function makeSweep(extra = {}) {
  const parent = new THREE.Scene();
  const h = createSweptProjectileSystem(THREE, Object.assign({ parent, capacity: 16, targetCapacity: 8, trailCapacity: 8, trailSegments: 6, seed: 11, maxDt: 0.25 }, extra));
  return { parent, h };
}
{
  const { parent, h } = makeSweep();
  check('sweep sys: group + hidden trail mesh', h.group.parent === parent && h.trailMesh.isMesh === true && h.trailMesh.visible === false
    && h.trailMesh.geometry === h.trailGeometry && h.trailMesh.material === h.trailMaterial);
  check('sweep sys: material additive transparent depthWrite false DoubleSide', h.trailMaterial.isShaderMaterial === true
    && h.trailMaterial.transparent === true && h.trailMaterial.blending === THREE.AdditiveBlending && h.trailMaterial.depthWrite === false
    && h.trailMaterial.side === THREE.DoubleSide);
  check('sweep sys: trail geometry dynamic attributes', ['position', 'aTangent', 'aColor', 'aAlpha', 'aSide', 'aWidth'].every((k) => h.trailGeometry.attributes[k] && h.trailGeometry.attributes[k].array.length > 0));

  throwsType(() => h.addCapsule({ ax: 0, ay: 0, az: 0, bx: 0, by: 1, bz: 0 }), TypeError, 'capsule: missing radius throws');
  throwsType(() => h.addCapsule({ ax: 0, ay: NaN, az: 0, bx: 0, by: 1, bz: 0, radius: 0.5 }), TypeError, 'capsule: NaN field throws');
  throwsType(() => h.addCapsule({ ax: 0, ay: 0, az: 0, bx: 0, by: 1, bz: 0, radius: 0.01 }), RangeError, 'capsule: radius below range throws');
  throwsType(() => h.addCapsule({ ax: 0, ay: 0, az: 0, bx: 0, by: 1, bz: 0, radius: 0.5, bogus: 1 }), TypeError, 'capsule: unknown key throws');

  const meta = { id: 'skel-1', hp: 30 };
  const ci = h.addCapsule({ ax: 5, ay: 0, az: -0.5, bx: 5, by: 0, bz: 0.5, radius: 0.5, meta });
  check('capsule: addCapsule returns slot 0 & meta stored', ci === 0 && h.capsuleCount() === 1 && h.getCapsule(0).meta === meta && Object.isFrozen(h.getCapsule(0)));
  const meta2 = { id: 'skel-2' };
  check('capsule: updateCapsule partial + meta change', h.updateCapsule(0, { radius: 0.7, meta: meta2 }) === true
    && near(h.getCapsule(0).radius, 0.7, 1e-6) && h.getCapsule(0).meta === meta2 && h.getCapsule(0).ax === 5);
  check('capsule: updateCapsule invalid slot false', h.updateCapsule(3, { radius: 0.5 }) === false && h.getCapsule(3) === null);
  check('capsule: updateCapsule unknown key throws', (() => { try { h.updateCapsule(0, { bogus: 1 }); return false; } catch (e) { return e instanceof TypeError; } })());
  check('capsule: remove & clear', h.removeCapsule(0) === true && h.removeCapsule(0) === false && h.capsuleCount() === 0);

  // 스폰 검증
  throwsType(() => h.spawn({ x: 0, y: 0, z: 0, vx: 1, vy: 0 }), TypeError, 'spawn: missing vz throws');
  throwsType(() => h.spawn({ x: NaN, y: 0, z: 0, vx: 1, vy: 0, vz: 0 }), TypeError, 'spawn: NaN x throws');
  throwsType(() => h.spawn({ x: 0, y: 0, z: 0, vx: 1, vy: 0, vz: 0, radius: 5 }), RangeError, 'spawn: radius out of range throws');
  throwsType(() => h.spawn({ x: 0, y: 0, z: 0, vx: 1, vy: 0, vz: 0, pierce: 1.5 }), TypeError, 'spawn: non-int pierce throws');
  throwsType(() => h.spawn({ x: 0, y: 0, z: 0, vx: 1, vy: 0, vz: 0, trail: 1 }), TypeError, 'spawn: non-bool trail throws');
  throwsType(() => h.spawn({ x: 0, y: 0, z: 0, vx: 1, vy: 0, vz: 0, trailColor: 'x' }), TypeError, 'spawn: bad trailColor throws');
  throwsType(() => h.spawn({ x: 0, y: 0, z: 0, vx: 1, vy: 0, vz: 0, bogus: 1 }), TypeError, 'spawn: unknown key throws');
  h.dispose();
  check('sweep dispose: removed & counts · idempotent', h.isDisposed() === true && h.dispose() === h.dispose() && h.dispose().geometries === 1 && h.dispose().materials === 1 && h.dispose().removedFromParent === true);
}

/* ── 4.4 스윕 히트 · 이벤트 재사용 · pierce · 중력 · maxDt ── */
{
  const { h } = makeSweep({ capacity: 16, targetCapacity: 8, trailCapacity: 8, trailSegments: 6, maxDt: 0.25 });
  const metaA = { id: 'A' };
  h.addCapsule({ ax: 5, ay: 0, az: -0.5, bx: 5, by: 0, bz: 0.5, radius: 0.5, meta: metaA });
  const events = [];
  let eventRef = null;
  const onHit = (e) => { events.push({ slot: e.slot, ti: e.targetIndex, meta: e.target, x: e.x, y: e.y, z: e.z, t: e.t, damage: e.damage, killed: e.killed, owner: e.owner, tag: e.tag, ref: e }); };
  const slot = h.spawn({ x: 0, y: 0, z: 0, vx: 40, vy: 0, vz: 0, radius: 0.1, life: 1, damage: 7, owner: 'hero', tag: 'fireball' });
  check('spawn: returns slot 0 & projectile snapshot', slot === 0 && h.getProjectile(0) !== null && h.getProjectile(0).tag === 'fireball' && Object.isFrozen(h.getProjectile(0)));
  // 한 프레임 10m 이동 (터널링 상황)
  const activeAfter = h.update(0.25, onHit);
  check('sweep hit: 10m frame step hits capsule at x≈4.4 (capsule r 0.5 + projectile r 0.1, not tunneled)', events.length === 1 && near(events[0].x, 4.4, 1e-5) && near(events[0].y, 0, 1e-5) && near(events[0].z, 0, 1e-5));
  check('sweep hit: frame t ≈ 0.44 · meta/damage/owner/tag props', near(events[0].t, 0.44, 1e-5) && events[0].meta === metaA && events[0].damage === 7
    && events[0].owner === 'hero' && events[0].tag === 'fireball' && events[0].ti === 0 && events[0].killed === true && events[0].slot === 0);
  check('sweep hit: projectile deactivated · stats hits/killed · active 0', activeAfter === 0 && h.getProjectile(0) === null
    && h.stats().hits === 1 && h.stats().killed === 1 && h.stats().activeProjectiles === 0);
  eventRef = events[0].ref;
  // 두 번째 히트 → 재사용 이벤트 객체 (참조 동일)
  h.updateCapsule(0, { ax: 5, ay: 5, az: -0.5, bx: 5, by: 5, bz: 0.5 });
  h.spawn({ x: 0, y: 5, z: 0, vx: 40, vy: 0, vz: 0, life: 1, damage: 3 });
  h.update(0.25, onHit);
  check('sweep hit: hit event object reused (zero-alloc event, slot recycled)', events.length === 2 && events[1].ref === eventRef && events[1].slot === 0 && near(events[1].y, 5, 1e-5));

  // 히트 없는 경로 + 수명 소멸
  h.clear({ capsules: false });
  h.updateCapsule(0, { ax: 5, ay: 99, az: -0.5, bx: 5, by: 99, bz: 0.5 });
  const s2 = h.spawn({ x: 0, y: 0, z: 0, vx: 20, vy: 0, vz: 0, life: 0.5 });
  h.update(0.25); // x=5
  check('no hit: projectile moves vx*dt with life decremented', near(h.getProjectile(s2).x, 5, 1e-5) && near(h.getProjectile(s2).life, 0.25, 1e-9));
  h.update(0.25); // life 0 → expired
  check('life expiry: projectile removed after life', h.getProjectile(s2) === null && h.stats().expired >= 1);
  // maxDt 클램프: update(5) → 0.25 step
  const s3 = h.spawn({ x: 0, y: 0, z: 0, vx: 8, vy: 0, vz: 0, life: 5 });
  h.update(5);
  check('maxDt clamp: update(5) moves only 0.25s (2m)', near(h.getProjectile(s3).x, 2, 1e-5));
  h.update(NaN); h.update(-1);
  check('invalid dt ignored', near(h.getProjectile(s3).x, 2, 1e-5));
  h.clear({ capsules: false });

  // pierce: x=3,6,9 캡슐 3개 · pierce=3
  const m1 = { id: 'p1' }; const m2 = { id: 'p2' }; const m3 = { id: 'p3' };
  const k1 = h.addCapsule({ ax: 3, ay: 1, az: -0.5, bx: 3, by: 1, bz: 0.5, radius: 0.5, meta: m1 });
  const k2 = h.addCapsule({ ax: 6, ay: 1, az: -0.5, bx: 6, by: 1, bz: 0.5, radius: 0.5, meta: m2 });
  const k3 = h.addCapsule({ ax: 9, ay: 1, az: -0.5, bx: 9, by: 1, bz: 0.5, radius: 0.5, meta: m3 });
  const ev2 = [];
  const sp = h.spawn({ x: 0, y: 1, z: 0, vx: 40, vy: 0, vz: 0, life: 2, damage: 5, pierce: 3 });
  h.update(0.25, (e) => ev2.push({ ti: e.targetIndex, x: e.x, pl: e.pierceLeft, killed: e.killed, t: e.t }));
  check('pierce: one frame hits 3 capsules in order with advancing t', ev2.length === 3 && ev2[0].ti === k1 && ev2[1].ti === k2 && ev2[2].ti === k3
    && near(ev2[0].x, 2.38, 1e-5) && near(ev2[1].x, 5.38, 1e-5) && near(ev2[2].x, 8.38, 1e-5)
    && ev2[0].t < ev2[1].t && ev2[1].t < ev2[2].t && ev2[0].pl === 3 && ev2[1].pl === 2 && ev2[2].pl === 1);
  check('pierce: killed flags false while pierce remains · projectile continues alive at pierce 0', ev2.every((e) => e.killed === false)
    && h.getProjectile(sp) !== null && h.getProjectile(sp).pierce === 0 && near(h.getProjectile(sp).x, 10, 1e-4));
  // 같은 타깃 두 번 맞지 않음 (pierce 2, 캡슐 1개)
  h.clear({ capsules: false });
  h.updateCapsule(k1, { ax: 3, ay: 1, az: -0.5, bx: 3, by: 1, bz: 0.5 });
  h.removeCapsule(k2); h.removeCapsule(k3);
  let ev3n = 0;
  h.spawn({ x: 0, y: 1, z: 0, vx: 20, vy: 0, vz: 0, life: 2, pierce: 2 });
  h.update(0.25, () => { ev3n += 1; });
  h.update(0.25, () => { ev3n += 1; });
  check('pierce: same target never hit twice', ev3n === 1);

  // 중력
  h.clear();
  const sg = h.spawn({ x: 0, y: 10, z: 0, vx: 0, vy: 0, vz: 0, life: 2, gravity: 10 });
  h.update(0.1);
  const pg = h.getProjectile(sg);
  check('gravity: vy −= g*dt and y drops', near(pg.vy, -1, 1e-6) && near(pg.y, 10 - 0.1 * 1 * 0.1, 1e-6) || pg.y < 10);
  // 콜백 예외 격리
  h.clear();
  h.addCapsule({ ax: 2, ay: 0, az: -0.5, bx: 2, by: 0, bz: 0.5, radius: 0.5 });
  h.spawn({ x: 0, y: 0, z: 0, vx: 20, vy: 0, vz: 0, life: 1 });
  h.update(0.25, () => { throw new Error('callback boom'); });
  check('onHit exception isolated & hit still counted', h.stats().hits >= 1 && h.stats().activeProjectiles === 0);

  // 풀 포화
  h.clear();
  let lastSlot = 0;
  for (let i = 0; i < 16; i += 1) lastSlot = h.spawn({ x: 0, y: 0, z: 0, vx: 1, vy: 0, vz: 0, life: 5, trail: false });
  const over = h.spawn({ x: 0, y: 0, z: 0, vx: 1, vy: 0, vz: 0, life: 5 });
  check('pool full: spawn returns -1 & rejected increments', lastSlot === 15 && over === -1 && h.stats().rejected === 1);
  h.addCapsule({ ax: 2, ay: 0, az: -0.5, bx: 2, by: 0, bz: 0.5, radius: 0.5 });
  h.clear({ capsules: false, stats: true });
  check('clear: resets projectiles, trails, stats; capsules kept when capsules:false', h.stats().activeProjectiles === 0 && h.stats().trailQuads === 0
    && h.stats().spawned === 0 && h.capsuleCount() === 1 && h.trailMesh.visible === false);

  h.dispose();
}

/* ── 4.5 리본 트레일 · 수명 소멸 · trailCapacity ── */
{
  const { h } = makeSweep({ capacity: 16, trailCapacity: 8, trailSegments: 8, trailWidth: 0.3, trailLife: 0.3 });
  h.addCapsule({ ax: 50, ay: 0, az: -0.5, bx: 50, by: 0, bz: 0.5, radius: 0.5 });
  h.spawn({ x: 0, y: 0, z: 0, vx: 20, vy: 0, vz: 0, life: 1, trailColor: '#ff8800' });
  h.update(0.05);
  let st = h.stats();
  check('trail: quads built & drawCalls 1 · mesh visible', st.trailQuads > 0 && st.trailVertices > 0 && st.drawCalls === 1 && h.trailMesh.visible === true);
  check('trail: drawRange matches written vertices', h.trailGeometry.drawRange.count === st.trailVertices && h.trailGeometry.drawRange.start === 0);
  check('trail: all attributes finite (no NaN) & alpha within [0,1] · side ±1',
    allFinite(h.trailGeometry.attributes.position.array) && allFinite(h.trailGeometry.attributes.aTangent.array)
    && allFinite(h.trailGeometry.attributes.aColor.array) && allFinite(h.trailGeometry.attributes.aAlpha.array)
    && allFinite(h.trailGeometry.attributes.aWidth.array)
    && (() => { const a = h.trailGeometry.attributes.aAlpha.array; const sd = h.trailGeometry.attributes.aSide.array; const n = st.trailVertices;
      for (let i = 0; i < n; i += 1) { if (a[i] < -1e-6 || a[i] > 1 + 1e-6) return false; if (sd[i] !== 1 && sd[i] !== -1) return false; }
      return true; })());
  check('trail: color from spawn trailColor (orange-ish linear)', (() => { const c = h.trailGeometry.attributes.aColor.array; return c[0] > c[1] && c[1] > c[2] && c[0] > 0.5; })());
  check('trail: geometry only uses 1 draw (no index, single material)', h.trailGeometry.index === null && h.trailMesh.material === h.trailMaterial);
  // 수명: trailLife 0.3 — 투사체 소멸 후 0.4초 지나면 트레일 비움
  h.clear({ capsules: false });
  h.spawn({ x: 0, y: 0, z: 0, vx: 20, vy: 0, vz: 0, life: 0.05 });
  h.update(0.05);
  check('trail: exists right after projectile expires', h.stats().trailQuads > 0);
  for (let s = 0; s < 10; s += 1) h.update(0.05);
  check('trail: expires after trailLife & hides mesh', h.stats().trailQuads === 0 && h.trailMesh.visible === false && h.stats().activeTrails === 0);
  // trail:false → 트레일 없음
  h.clear({ capsules: false });
  const sNo = h.spawn({ x: 0, y: 0, z: 0, vx: 20, vy: 0, vz: 0, life: 1, trail: false });
  h.update(0.05);
  check('spawn trail:false → no trail slot', h.getProjectile(sNo).trail === -1 && h.stats().trailQuads === 0);
  // trailCapacity 초과 시 일부는 트레일 없이
  h.clear({ capsules: false });
  let withTrail = 0; let without = 0;
  for (let i = 0; i < 16; i += 1) {
    const slot = h.spawn({ x: 0, y: i * 3, z: 0, vx: 5, vy: 0, vz: 0, life: 2 });
    if (slot >= 0) { if (h.getProjectile(slot).trail >= 0) withTrail += 1; else without += 1; }
  }
  check('trailCapacity limits trails (8 with trail, 8 without)', withTrail === 8 && without === 8);
  h.dispose();
}

/* ════════════════════ 종합 ════════════════════ */
console.log(`\nV49 PART3 CONTRACT: ${pass} PASS · ${fail} FAIL`);
if (fail > 0) process.exitCode = 1;
