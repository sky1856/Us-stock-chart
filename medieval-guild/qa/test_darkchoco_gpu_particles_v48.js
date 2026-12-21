// test_darkchoco_gpu_particles_v48.js — 《다크 솔트》 다크초코 3D 엔진 v4.8 「GPU 파티클 풀 · 잔상 · 발자국」 Node 단위·계약 QA
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_darkchoco_gpu_particles_v48.js
//
//  · 실제 medieval-guild/tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 파티클: 8종 프리셋 · 단일 InstancedMesh(onBeforeCompile 계약) · 속성 기록 범위 · 결정론 시드 · 링 버퍼 오버플로우 재사용
//           · 수명/바운스/크기감쇠/색상 헬퍼 ↔ 셰이더 식 일치 · 스폰/업데이트 THREE 할당 0 · dispose 멱등
//  · 예산: p95 거버너(강하/유지/복구 히스테리시스) · setBudgetScale 소수 누적 예산 · autoThrottle
//  · 잔상: LatheGeometry 프레넬 ShaderMaterial · 16 링버퍼 재사용 · push 검증 · 수명 소멸 · dispose 멱등
//  · 발자국: puddle/mud/scratch 64 링버퍼 · footstep 표면 매핑 · polygonOffset · dispose 멱등
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import M, {
  MODULE_ID, MODULE_VERSION,
  PARTICLE_SHAPES, PARTICLE_KINDS, PARTICLE_KIND_IDS, PARTICLE_PRESETS,
  BUDGET_SCALES, normalizeBudgetScale, POOL_OPTION_RANGES, normalizePoolOptions,
  GOVERNOR_OPTION_RANGES, createBudgetGovernor,
  srgbChannelToLinear, hexToLinearRGB,
  sampleParticleMotion, sampleParticleStyle,
  SHADER_SOURCES,
  createGpuParticlePool,
  AFTERIMAGE_CAP, AFTERIMAGE_PALETTES, AFTERIMAGE_OPTION_RANGES, normalizeAfterimageOptions, createAfterimageTrail,
  FOOTPRINT_CAP, FOOTPRINT_TYPES, FOOTPRINT_TYPE_IDS, FOOTPRINT_DEFAULTS, FOOTPRINT_OPTION_RANGES, normalizeFootprintOptions, createFootprintPool,
} from '../src/dungeon/darkchoco_gpu_particles_v48.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');

let pass = 0;
let fail = 0;
const failures = [];
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; failures.push(name); console.log('FAIL: ' + name); }
}
const near = (a, b, eps = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
function throwsCtor(fn, ctor, name) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  check(name, err !== null && (ctor ? err instanceof ctor : true));
}
function isFiniteArray(a) {
  for (let i = 0; i < a.length; i += 1) if (!Number.isFinite(a[i])) return false;
  return true;
}

/* zero-alloc 추적용 THREE 프록시(생성/호출 카운트) */
const allocCount = { n: 0 };
const TrackedTHREE = new Proxy(THREE, {
  get(target, prop) {
    const v = target[prop];
    if (typeof v === 'function' && /^[A-Z]/.test(String(prop))) {
      return new Proxy(v, {
        construct(t, args) { allocCount.n += 1; return Reflect.construct(t, args, t); },
        apply(t, thisArg, args) { allocCount.n += 1; return Reflect.apply(t, thisArg, args); },
      });
    }
    return v;
  },
});

const SOURCE = readFileSync(new URL('../src/dungeon/darkchoco_gpu_particles_v48.js', import.meta.url), 'utf8');
const fakeParent = () => {
  const p = {
    children: [], added: 0, removed: 0,
    add(o) { this.children.push(o); o.parent = this; this.added += 1; },
    remove(o) { const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); o.parent = null; this.removed += 1; },
  };
  return p;
};

/* ════════════════ 1. 정적 규율 · 상수 ════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('소스: Math.random 없음', !SOURCE.includes('Math.random('));
check('소스: Date.now/performance.now 없음', !SOURCE.includes('Date.now') && !SOURCE.includes('performance.now'));
check('소스: window./document. 직접 접근 없음', !SOURCE.includes('window.') && !SOURCE.includes('document.'));
check('소스: eval/new Function 없음', !/\beval\s*\(/.test(SOURCE) && !/new Function\s*\(/.test(SOURCE));
check('소스: import 문 없음(THREE 주입식 독립 모듈)', !/^\s*import\s/m.test(SOURCE));
check('소스: require 문 없음', !/\brequire\s*\(/.test(SOURCE));
check('MODULE_ID', MODULE_ID === 'darkchoco_gpu_particles_v48');
check('MODULE_VERSION', MODULE_VERSION === '48.0.0');
check('default export 전 빌더 포함', M.MODULE_ID === MODULE_ID && M.createGpuParticlePool === createGpuParticlePool
  && M.createAfterimageTrail === createAfterimageTrail && M.createFootprintPool === createFootprintPool
  && M.createBudgetGovernor === createBudgetGovernor && M.SHADER_SOURCES === SHADER_SOURCES && Object.isFrozen(M));
check('PARTICLE_KINDS 8종', PARTICLE_KINDS.length === 8 && ['swordSparks', 'flameEmbers', 'iceShards', 'magicScatter', 'hitBlood', 'footDust', 'goddessGold', 'weatherSplash'].every((k) => PARTICLE_KINDS.includes(k)));
check('PARTICLE_SHAPES 0..7 유일', Object.values(PARTICLE_SHAPES).sort((a, b) => a - b).join(',') === '0,1,2,3,4,5,6,7');
check('PARTICLE_KIND_IDS 0..7', Object.values(PARTICLE_KIND_IDS).sort((a, b) => a - b).join(',') === '0,1,2,3,4,5,6,7');
check('PARTICLE_PRESETS 동결 · 8종', Object.isFrozen(PARTICLE_PRESETS) && PARTICLE_KINDS.every((k) => Object.isFrozen(PARTICLE_PRESETS[k]) && PARTICLE_PRESETS[k].shapeId === PARTICLE_SHAPES[PARTICLE_PRESETS[k].shape]));
check('프리셋 방향 단위벡터', PARTICLE_KINDS.every((k) => { const p = PARTICLE_PRESETS[k]; return near(Math.sqrt(p.dirX * p.dirX + p.dirY * p.dirY + p.dirZ * p.dirZ), 1, 1e-6); }));
check('프리셋 수명/속도/크기 범위 유효', PARTICLE_KINDS.every((k) => { const p = PARTICLE_PRESETS[k]; return p.lifeMin > 0 && p.lifeMax >= p.lifeMin && p.speedMax >= p.speedMin && p.size0Max >= p.size0Min && p.size1Max >= p.size1Min && p.opacity > 0 && p.opacity <= 1; }));
check('BUDGET_SCALES = [1, 0.5, 0.25]', BUDGET_SCALES.length === 3 && BUDGET_SCALES[0] === 1 && BUDGET_SCALES[1] === 0.5 && BUDGET_SCALES[2] === 0.25);
check('normalizeBudgetScale 허용 3종', normalizeBudgetScale(1) === 1 && normalizeBudgetScale(0.5) === 0.5 && normalizeBudgetScale(0.25) === 0.25);
check('normalizeBudgetScale 비허용 → null', normalizeBudgetScale(0.33) === null && normalizeBudgetScale(0) === null && normalizeBudgetScale(NaN) === null && normalizeBudgetScale('0.5') === null && normalizeBudgetScale(2) === null);
check('POOL_OPTION_RANGES capacity 512~1024 기본 1024', POOL_OPTION_RANGES.capacity.min === 512 && POOL_OPTION_RANGES.capacity.max === 1024 && POOL_OPTION_RANGES.capacity.def === 1024);
check('AFTERIMAGE_CAP 16 · FOOTPRINT_CAP 64', AFTERIMAGE_CAP === 16 && FOOTPRINT_CAP === 64);
check('잔상 capacity 최대 16 · 발자국 capacity 최대 64', AFTERIMAGE_OPTION_RANGES.capacity.max === 16 && FOOTPRINT_OPTION_RANGES.capacity.max === 64);
check('FOOTPRINT_TYPES 3종', FOOTPRINT_TYPES.join(',') === 'puddle,mud,scratch' && FOOTPRINT_TYPE_IDS.puddle === 0 && FOOTPRINT_TYPE_IDS.mud === 1 && FOOTPRINT_TYPE_IDS.scratch === 2);
check('잔상 팔레트 4종', Object.keys(AFTERIMAGE_PALETTES).length === 4 && ['dash', 'dodge', 'boss', 'arcane'].every((k) => typeof AFTERIMAGE_PALETTES[k] === 'number'));
check('SHADER_SOURCES 동결', Object.isFrozen(SHADER_SOURCES));
check('파티클 버텍스: 인스턴스 어트리뷰트 7종 선언', SHADER_SOURCES.PARTICLE_ATTRIBUTES.every((a) => SHADER_SOURCES.particleVertex.includes('attribute') && SHADER_SOURCES.particleVertex.includes(a)));
check('파티클 버텍스: uTime 유니폼 + 수명 계산', SHADER_SOURCES.particleVertex.includes('uniform float uTime;') && SHADER_SOURCES.particleVertex.includes('uTime - aLife.x'));
check('파티클 버텍스: 등가속·바운스 식(JS 헬퍼와 동일 토큰)', ['aOrigin + aVelocity * age', '0.5 * g * age * age', 'float tHit', 'float vDown', 'float vUp = vDown * rest', 'vUp * t2 - 0.5 * g * t2 * t2'].every((t) => SHADER_SOURCES.particleVertex.includes(t)));
check('파티클 버텍스: 크기 감쇠·색상 그래디언트·페이드 식', ['float s = t * t * (3.0 - 2.0 * t);', 'mix(aSize.x, aSize.y, s)', 'mix(aColorA, aColorB, t)', 'smoothstep(0.0, 0.06, t)', 'aMeta.y * fadeIn * (1.0 - t)'].every((t) => SHADER_SOURCES.particleVertex.includes(t)));
check('파티클 버텍스: 빌보드 + streak 진행방향 정렬', SHADER_SOURCES.particleVertex.includes('mv.xy += q * size;') && SHADER_SOURCES.particleVertex.includes('if (isStreak > 0.5) along = vdir;'));
check('파티클 프래그먼트: 8종 형태 분기', ['shape < 0.5', 'shape < 1.5', 'shape < 2.5', 'shape < 3.5', 'shape < 4.5', 'shape < 5.5', 'shape < 6.5', 'smoothstep(0.45, 0.62, r)'].every((t) => SHADER_SOURCES.particleFragment.includes(t)));
check('파티클 프래그먼트: r147 톤맵·인코딩 청크', SHADER_SOURCES.particleFragment.includes('#include <tonemapping_fragment>') && SHADER_SOURCES.particleFragment.includes('#include <encodings_fragment>'));
check('잔상 셰이더: instanceMatrix + 프레넬 + 수명 페이드', ['instanceMatrix', 'pow(1.0 - ndv, uFresnelPower)', 'smoothstep(0.0, 0.08, t)', 'pow(1.0 - t, 1.6)'].every((t) => SHADER_SOURCES.afterimageVertex.includes(t) || SHADER_SOURCES.afterimageFragment.includes(t)));
check('발자국 셰이더: 3종 패턴 + 링 확장', ['aState.z < 0.5', 'gpHash21', 'for (int i = 0; i < 4; i++)', 'vType < 0.5', 'vType < 1.5'].every((t) => SHADER_SOURCES.footprintVertex.includes(t) || SHADER_SOURCES.footprintFragment.includes(t)));

/* ════════════════ 2. 색상 · 물리/스타일 헬퍼 ════════════════ */
const col = new Float32Array(3);
check('srgbChannelToLinear: 0 → 0, 1 → 1', srgbChannelToLinear(0) === 0 && near(srgbChannelToLinear(1), 1, 1e-9));
check('srgbChannelToLinear: 0.5 → 0.21404', near(srgbChannelToLinear(0.5), 0.214041, 1e-5));
hexToLinearRGB(0x000000, col, 0);
check('hexToLinearRGB 0x000000 → 0', col[0] === 0 && col[1] === 0 && col[2] === 0);
hexToLinearRGB(0xffffff, col, 0);
check('hexToLinearRGB 0xffffff → 1', near(col[0], 1) && near(col[1], 1) && near(col[2], 1));
hexToLinearRGB(0x804020, col, 0);
check('hexToLinearRGB 0x804020 → 채널별 선형 변환', near(col[0], srgbChannelToLinear(128 / 255), 1e-6) && near(col[1], srgbChannelToLinear(64 / 255), 1e-6) && near(col[2], srgbChannelToLinear(32 / 255), 1e-6));
const outM = { x: 0, y: 0, z: 0 };
sampleParticleMotion({ x: 0, y: 2, z: 0, vx: 1, vy: 4, vz: 0, gravity: 10, restitution: 0, groundY: 0 }, 0.1, outM);
check('sampleParticleMotion: 등가속 (0.1s)', near(outM.x, 0.1) && near(outM.y, 2 + 0.4 - 0.05) && near(outM.z, 0));
sampleParticleMotion({ x: 0, y: 2, z: 0, vx: 1, vy: 4, vz: 0, gravity: 10, restitution: 0, groundY: 0 }, 1.0, outM);
check('sampleParticleMotion: 낙하 1s', near(outM.y, 1.0));
sampleParticleMotion({ x: 0, y: 2, z: 0, vx: 0, vy: 0, vz: 0, gravity: 10, restitution: 0, groundY: 0 }, 5.0, outM);
check('sampleParticleMotion: restitution 0 → 지면 클램프(음수 y 없음)', outM.y === 0);
const bounceMotion = { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, gravity: 10, restitution: 0.5, groundY: 0 };
const tHit = Math.sqrt(2 * 1 / 10);
sampleParticleMotion(bounceMotion, tHit * 0.5, outM);
const yBeforeHit = outM.y;
sampleParticleMotion(bounceMotion, tHit + 0.2236, outM);
const yApex = outM.y;
check('sampleParticleMotion: 바운스 전 낙하', near(yBeforeHit, 1 - 5 * (tHit * 0.5) * (tHit * 0.5), 1e-9));
check('sampleParticleMotion: 바운스 정점 = h·e² = 0.25m', near(yApex, 0.25, 1e-3));
sampleParticleMotion(bounceMotion, 3.0, outM);
check('sampleParticleMotion: 바운스 후 지면 안착(0)', outM.y === 0);
const eMotion = { x: 0, y: 1, z: 0, vx: 0, vy: 1, vz: 0, gravity: -1.3, restitution: 0, groundY: 0 };
sampleParticleMotion(eMotion, 1.0, outM);
check('sampleParticleMotion: 음의 중력(불티) → 상승', near(outM.y, 1 + 1 + 0.65));
const st = {};
sampleParticleStyle({ life: 1, size0: 0.1, size1: 0.2, opacity: 1, r0: 1, g0: 0.5, b0: 0, r1: 0, g1: 0, b1: 1 }, 0.0, st);
check('sampleParticleStyle: t=0 크기 size0 · 알파 0(페이드인)', near(st.size, 0.1) && st.alpha === 0);
sampleParticleStyle({ life: 1, size0: 0.1, size1: 0.2, opacity: 1, r0: 1, g0: 0.5, b0: 0, r1: 0, g1: 0, b1: 1 }, 0.5, st);
check('sampleParticleStyle: t=0.5 크기 0.15 · 알파 0.5 · 색 중간', near(st.size, 0.15) && near(st.alpha, 0.5) && near(st.r, 0.5) && near(st.g, 0.25) && near(st.b, 0.5));
sampleParticleStyle({ life: 1, size0: 0.1, size1: 0.2, opacity: 0.8, r0: 1, g0: 0.5, b0: 0, r1: 0, g1: 0, b1: 1 }, 1.0, st);
check('sampleParticleStyle: t=1 크기 size1 · 알파 0', near(st.size, 0.2) && st.alpha === 0 && near(st.r, 0) && near(st.b, 1));

/* ════════════════ 3. 예산 거버너 · 스로틀 ════════════════ */
throwsCtor(() => createBudgetGovernor({ nope: 1 }), TypeError, '거버너: 알 수 없는 옵션 → TypeError');
throwsCtor(() => createBudgetGovernor({ windowSize: 4 }), RangeError, '거버너: windowSize 하한 → RangeError');
throwsCtor(() => createBudgetGovernor({ sustainFrames: 500 }), RangeError, '거버너: sustainFrames 상한 → RangeError');
throwsCtor(() => createBudgetGovernor({ p95HighMs: 10, p95LowMs: 14 }), RangeError, '거버너: high <= low → RangeError');
{
  const g = createBudgetGovernor({ windowSize: 20, sustainFrames: 5, p95HighMs: 22, p95LowMs: 14 });
  check('거버너: 초기 scale 1 · p95 0', g.getScale() === 1 && g.getP95Ms() === 0 && g.getSampleCount() === 0);
  check('거버너: 잘못된 frameMs 무시', g.record(NaN) === 1 && g.record(-5) === 1 && g.record(0) === 1 && g.getSampleCount() === 0);
  // p95 계산: 20프레임 중 2개만 30ms 나머지 10ms → p95(19번째 값) = 30
  const g2 = createBudgetGovernor({ windowSize: 20, sustainFrames: 20, p95HighMs: 22, p95LowMs: 14 });
  for (let i = 0; i < 18; i += 1) g2.record(10);
  g2.record(30); g2.record(30);
  check('거버너: p95(20표본, 30ms 2개) = 30', near(g2.getP95Ms(), 30, 1e-6));
  for (let i = 0; i < 18; i += 1) g2.record(10);
  check('거버너: 30ms 2개 남은 20표본 → p95 = 30', near(g2.getP95Ms(), 30, 1e-6));
  g2.record(10);
  check('거버너: 30ms 1개만 남으면 p95 = 10 (19번째 값)', near(g2.getP95Ms(), 10, 1e-6));
}
{
  const g = createBudgetGovernor({});
  for (let i = 0; i < 58; i += 1) g.record(33.3);
  check('거버너: 58 느린 프레임 → 아직 1 (지속 29/30)', g.getScale() === 1 && g.stats().slowStreak === 29, JSON.stringify(g.stats()));
  g.record(33.3);
  check('거버너: 59번째 느린 프레임 → 0.5 강하', g.getScale() === 0.5 && g.stats().downgrades === 1, JSON.stringify(g.stats()));
  for (let i = 0; i < 29; i += 1) g.record(33.3);
  const s1 = g.stats();
  for (let i = 0; i < 30; i += 1) g.record(33.3);
  const s2 = g.stats();
  check('거버너: 느린 프레임 지속 → 0.25 까지 강하 · 이후 유지', s1.scale === 0.5 && s2.scale === 0.25 && s2.downgrades === 2, JSON.stringify(s2));
  for (let i = 0; i < 200; i += 1) g.record(18); // 중간 구간(14~22) → 히스테리시스 유지
  check('거버너: 중간 프레임(18ms)은 0.25 유지 · 스트릭 0', g.getScale() === 0.25 && g.stats().slowStreak === 0 && g.stats().fastStreak === 0, JSON.stringify(g.stats()));
  let framesToRecover = 0;
  while (g.getScale() < 1 && framesToRecover < 400) { g.record(8); framesToRecover += 1; }
  check('거버너: 빠른 프레임 지속 → 0.5 → 1 복구', g.getScale() === 1 && g.stats().upgrades === 2 && framesToRecover > 30, `frames=${framesToRecover} ${JSON.stringify(g.stats())}`);
  g.setScale(0.5);
  check('거버너: setScale(0.5) 동기화 · 비허용 무시', g.getScale() === 0.5 && g.setScale(0.33) === 0.5 && g.getScale() === 0.5);
  g.reset();
  check('거버너: reset 초기화', g.getScale() === 1 && g.getSampleCount() === 0 && g.stats().downgrades === 0);
}

/* ════════════════ 4. 파티클 풀 — 생성 옵션 fail-closed ════════════════ */
throwsCtor(() => createGpuParticlePool(null), TypeError, '풀: THREE 없음 → TypeError');
throwsCtor(() => createGpuParticlePool(THREE, { nope: 1 }), TypeError, '풀: 알 수 없는 옵션 → TypeError');
throwsCtor(() => createGpuParticlePool(THREE, { capacity: 511 }), RangeError, '풀: capacity 511 → RangeError');
throwsCtor(() => createGpuParticlePool(THREE, { capacity: 1025 }), RangeError, '풀: capacity 1025 → RangeError');
throwsCtor(() => createGpuParticlePool(THREE, { capacity: 600.5 }), TypeError, '풀: capacity 비정수 → TypeError');
throwsCtor(() => createGpuParticlePool(THREE, { seed: -1 }), RangeError, '풀: seed 음수 → RangeError');
throwsCtor(() => createGpuParticlePool(THREE, { autoThrottle: 'yes' }), TypeError, '풀: autoThrottle 비boolean → TypeError');
throwsCtor(() => createGpuParticlePool(THREE, { p95HighMs: 10, p95LowMs: 14 }), RangeError, '풀: p95High <= p95Low → RangeError');
throwsCtor(() => createGpuParticlePool(THREE, { parent: {} }), TypeError, '풀: parent add/remove 없음 → TypeError');
check('normalizePoolOptions 기본값', (() => { const o = normalizePoolOptions(); return o.capacity === 1024 && o.autoThrottle === true && o.p95HighMs === 22 && o.p95LowMs === 14 && o.windowSize === 90 && o.sustainFrames === 30 && o.parent === null; })());

/* ════════════════ 5. 파티클 풀 — 계약 · onBeforeCompile ════════════════ */
{
  const o = normalizePoolOptions({ capacity: 768, seed: 123, autoThrottle: false });
  const pool = createGpuParticlePool(THREE, { capacity: o.capacity, seed: o.seed, autoThrottle: o.autoThrottle });
  check('풀: InstancedMesh 768', pool.mesh instanceof THREE.InstancedMesh && pool.mesh.count === 768 && pool.capacity === 768);
  check('풀: frustumCulled false · renderOrder · matrixAutoUpdate false', pool.mesh.frustumCulled === false && pool.mesh.renderOrder === 990 && pool.mesh.matrixAutoUpdate === false);
  check('풀: PlaneGeometry + InstancedBufferAttribute 7종', pool.geometry instanceof THREE.PlaneGeometry
    && SHADER_SOURCES.PARTICLE_ATTRIBUTES.every((k) => pool.geometry.attributes[k] instanceof THREE.InstancedBufferAttribute));
  check('풀: 어트리뷰트 배열 길이 = capacity × itemSize', pool.geometry.attributes.aOrigin.array.length === 768 * 3
    && pool.geometry.attributes.aVelocity.array.length === 768 * 3 && pool.geometry.attributes.aLife.array.length === 768 * 4
    && pool.geometry.attributes.aSize.array.length === 768 * 4 && pool.geometry.attributes.aColorA.array.length === 768 * 3
    && pool.geometry.attributes.aColorB.array.length === 768 * 3 && pool.geometry.attributes.aMeta.array.length === 768 * 4);
  check('풀: MeshBasicMaterial transparent · depthWrite false · DoubleSide', pool.material instanceof THREE.MeshBasicMaterial
    && pool.material.transparent === true && pool.material.depthWrite === false && pool.material.side === THREE.DoubleSide);
  check('풀: onBeforeCompile · customProgramCacheKey', typeof pool.material.onBeforeCompile === 'function' && typeof pool.material.customProgramCacheKey === 'function');
  const fakeShader = { uniforms: {}, vertexShader: '', fragmentShader: '' };
  pool.material.onBeforeCompile(fakeShader);
  check('풀: onBeforeCompile — uTime 공유 uniform 객체 동일성', fakeShader.uniforms.uTime === pool.uniforms.uTime);
  check('풀: onBeforeCompile — 커스텀 버텍스/프래그먼트 주입', fakeShader.vertexShader === SHADER_SOURCES.particleVertex && fakeShader.fragmentShader === SHADER_SOURCES.particleFragment);
  check('풀: customProgramCacheKey 고정', pool.material.customProgramCacheKey() === pool.material.customProgramCacheKey() && pool.material.customProgramCacheKey().includes(MODULE_ID));
  const st0 = pool.stats();
  check('풀: 초기 stats', st0.capacity === 768 && st0.head === 0 && st0.spawned === 0 && st0.alive === 0 && st0.drawCalls === 1 && st0.budgetScale === 1 && st0.autoThrottle === false);

  /* 결정론 — 같은 시드 두 풀 동일 · 다른 시드 상이 */
  const poolA = createGpuParticlePool(THREE, { capacity: 512, seed: 0xabc, autoThrottle: false });
  const poolB = createGpuParticlePool(THREE, { capacity: 512, seed: 0xabc, autoThrottle: false });
  const poolC = createGpuParticlePool(THREE, { capacity: 512, seed: 0xabd, autoThrottle: false });
  const dirUp = { x: 0, y: 1, z: 0 };
  for (const k of PARTICLE_KINDS) {
    poolA.emit(k, 1, 0.5, 2, { count: 6, dir: dirUp, power: 1.2, radius: 0.2, groundY: 0 });
    poolB.emit(k, 1, 0.5, 2, { count: 6, dir: dirUp, power: 1.2, radius: 0.2, groundY: 0 });
    poolC.emit(k, 1, 0.5, 2, { count: 6, dir: dirUp, power: 1.2, radius: 0.2, groundY: 0 });
  }
  let same = true; let diff = false;
  for (const k of Object.keys(poolA.attributes)) {
    const a = poolA.attributes[k].array; const b = poolB.attributes[k].array; const c = poolC.attributes[k].array;
    for (let i = 0; i < a.length; i += 1) { if (a[i] !== b[i]) same = false; if (a[i] !== c[i]) diff = true; }
  }
  check('풀: 결정론 — 같은 시드 동일 속성 배열', same && poolA.stats().spawned === poolB.stats().spawned && poolA.stats().spawned === 48);
  check('풀: 다른 시드 → 다른 속성 배열', diff);
  check('풀: 8종 모두 spawned 합 = 48', poolA.stats().kinds.reduce((s, v) => s + v, 0) === 48 && poolA.stats().kinds.every((v) => v === 6));
  check('풀: head = 48', poolA.stats().head === 48);
  check('풀: 모든 속성 유한값', Object.keys(poolA.attributes).every((k) => isFiniteArray(poolA.attributes[k].array)));

  /* 속성 기록 검증 — kind 별 1개 스폰 */
  for (const k of PARTICLE_KINDS) {
    const pr = PARTICLE_PRESETS[k];
    const p = createGpuParticlePool(THREE, { capacity: 512, seed: 7, autoThrottle: false });
    const n = p.emit(k, 3, 1.2, -2, { count: 1, power: 1, radius: 0, groundY: 0.1 });
    const g = p.attributes;
    const ok = n === 1
      && g.aOrigin.array[0] === 3 && near(g.aOrigin.array[1], 1.2, 1e-6) && g.aOrigin.array[2] === -2
      && g.aLife.array[0] === 0 && g.aLife.array[1] >= pr.lifeMin && g.aLife.array[1] <= pr.lifeMax
      && near(g.aLife.array[2], pr.gravity, 1e-5) && near(g.aLife.array[3], pr.restitution, 1e-6)
      && g.aSize.array[0] >= pr.size0Min && g.aSize.array[0] <= pr.size0Max
      && g.aSize.array[1] >= pr.size1Min && g.aSize.array[1] <= pr.size1Max
      && near(g.aSize.array[2], 0.1, 1e-6) && g.aSize.array[3] >= pr.stretchMin && g.aSize.array[3] <= pr.stretchMax
      && g.aMeta.array[0] === pr.shapeId && near(g.aMeta.array[1], pr.opacity, 1e-6)
      && g.aMeta.array[2] >= 0 && g.aMeta.array[2] < 1 && g.aMeta.array[3] >= pr.spinMin && g.aMeta.array[3] <= pr.spinMax;
    const speed = Math.sqrt(g.aVelocity.array[0] ** 2 + g.aVelocity.array[1] ** 2 + g.aVelocity.array[2] ** 2);
    const colA = [];
    hexToLinearRGB(pr.colorA, colA, 0);
    const colB = [];
    hexToLinearRGB(pr.colorB, colB, 0);
    check('풀[' + k + ']: 속성 기록(수명·중력·크기·형태·색·속도)', ok
      && speed >= pr.speedMin - 1e-5 && speed <= pr.speedMax + 1e-5
      && near(g.aColorA.array[0], colA[0], 1e-6) && near(g.aColorA.array[1], colA[1], 1e-6) && near(g.aColorA.array[2], colA[2], 1e-6)
      && near(g.aColorB.array[0], colB[0], 1e-6) && near(g.aColorB.array[1], colB[1], 1e-6) && near(g.aColorB.array[2], colB[2], 1e-6));
  }

  /* 방향 cone: dir (1,0,0) 이면 swordSparks 는 항상 +x 성분(cone 0.62 < 1) */
  {
    const p = createGpuParticlePool(THREE, { capacity: 512, seed: 11, autoThrottle: false });
    p.emit('swordSparks', 0, 1, 0, { count: 64, dir: { x: 1, y: 0, z: 0 }, power: 2 });
    let allPosX = true; let speedOk = true;
    const pr = PARTICLE_PRESETS.swordSparks;
    for (let i = 0; i < 64; i += 1) {
      const vx = p.attributes.aVelocity.array[i * 3];
      const vy = p.attributes.aVelocity.array[i * 3 + 1];
      const vz = p.attributes.aVelocity.array[i * 3 + 2];
      const sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
      if (!(vx > 0)) allPosX = false;
      if (sp < pr.speedMin * 2 - 1e-4 || sp > pr.speedMax * 2 + 1e-4) speedOk = false;
    }
    check('풀: emit dir (1,0,0) · power 2 → 전부 +x · 속도 2배 범위', allPosX && speedOk);
  }

  /* 잘못된 런타임 입력은 조용히 거부/무시 */
  {
    const p = createGpuParticlePool(THREE, { capacity: 512, seed: 3, autoThrottle: false });
    check('풀: 알 수 없는 kind → 0', p.emit('nope', 0, 0, 0) === 0 && p.emit(-1, 0, 0, 0) === 0 && p.emit(null, 0, 0, 0) === 0);
    check('풀: NaN 좌표 → 0', p.emit('swordSparks', NaN, 0, 0) === 0 && p.emit('swordSparks', 0, Infinity, 0) === 0);
    check('풀: rejected 카운터', p.stats().rejected === 5 && p.stats().spawned === 0);
    const n = p.emit('swordSparks', 0, 1, 0, { count: 0, power: 99, radius: -1, dir: { x: 0, y: 0, z: 0 } });
    check('풀: 잘못된 opts 필드는 무시 → 기본 count 로 스폰', n === PARTICLE_PRESETS.swordSparks.count);
    check('풀: burst(pos) 위임', p.burst('flameEmbers', { x: 1, y: 2, z: 3 }, { count: 2 }) === 2 && p.stats().head === PARTICLE_PRESETS.swordSparks.count + 2);
    check('풀: burst 잘못된 pos → 0', p.burst('flameEmbers', null) === 0);
  }

  /* 예산 스케일 */
  {
    const p = createGpuParticlePool(THREE, { capacity: 512, seed: 5, autoThrottle: false });
    check('풀: setBudgetScale(0.33) 비허용 → 1 유지', p.setBudgetScale(0.33) === 1 && p.getBudgetScale() === 1);
    check('풀: setBudgetScale(0.5) → 0.5', p.setBudgetScale(0.5) === 0.5 && p.getBudgetScale() === 0.5);
    check('풀: 50% — count 10 → 5 스폰', p.emit('iceShards', 0, 1, 0, { count: 10 }) === 5);
    p.setBudgetScale(0.25);
    check('풀: 25% — count 4 → 1 스폰', p.emit('iceShards', 0, 1, 0, { count: 4 }) === 1);
    let total = 0;
    for (let i = 0; i < 8; i += 1) total += p.emit('iceShards', 0, 1, 0, { count: 1 });
    check('풀: 25% 소수 누적 — count 1 × 8회 → 정확히 2 스폰', total === 2);
    p.setBudgetScale(1);
    check('풀: 100% 복귀 — count 10 → 10 스폰', p.emit('iceShards', 0, 1, 0, { count: 10 }) === 10);
    check('풀: throttled 카운터 기록', p.stats().throttled === (10 - 5) + (4 - 1) + (8 - 2));

    // 회귀(Dot #350 반례): 25%에서 피격·검기·빙결·먼지를 count 1씩 같은 순서로 100회
    // 종전엔 공용 누적으로 0·0·0·100(먼지만 스폰). 이제 종류별 소수 잔여를 분리해 각 25.
    const pm = createGpuParticlePool(THREE, { capacity: 1024, seed: 11, autoThrottle: false });
    pm.setBudgetScale(0.25);
    const mixOrder = ['hitBlood', 'swordSparks', 'iceShards', 'footDust'];
    const perCall = [];
    for (let i = 0; i < 100; i += 1) for (const k of mixOrder) perCall.push(pm.emit(k, 0, 1, 0, { count: 1 }));
    const mixStats = pm.stats();
    const mixKinds = mixStats.kinds; // 0 swordSparks · 2 iceShards · 4 hitBlood · 5 footDust
    check('풀: 25% 혼합 4종 × 100회 → 종류별 25·25·25·25 (총 100 · 마지막 몰림 0)',
      mixKinds[4] === 25 && mixKinds[0] === 25 && mixKinds[2] === 25 && mixKinds[5] === 25 &&
      mixKinds[1] === 0 && mixKinds[3] === 0 && mixKinds[6] === 0 && mixKinds[7] === 0 &&
      mixStats.spawned === 100 && mixStats.requested === 400 && mixStats.throttled === 300);
    check('풀: 25% 혼합 호출 — 종류마다 4번째 호출에 1개 결정론 스폰 · 잔여 0',
      perCall.length === 400 && perCall.every((n, i) => n === (Math.floor(i / 4) % 4 === 3 ? 1 : 0)) &&
      mixStats.budgetAccumByKind.every((v) => Math.abs(v) < 1e-9));
    pm.setBudgetScale(0.5);
    const altA = []; const altB = [];
    for (let i = 0; i < 4; i += 1) {
      altA.push(pm.emit('hitBlood', 0, 1, 0, { count: 1 }));
      altB.push(pm.emit('swordSparks', 0, 1, 0, { count: 1 }));
    }
    check('풀: 50% 혼합 2종 교차 → 각 종류 2스폰(종류별 잔여 분리)', altA.join(',') === '0,1,0,1' && altB.join(',') === '0,1,0,1');
    pm.setBudgetScale(0.25);
    pm.emit('hitBlood', 0, 1, 0, { count: 1 }); // 잔여 0.25만 쌓음
    check('풀: 소수 잔여가 종류별로 기록됨', near(pm.stats().budgetAccumByKind[4], 0.25, 1e-9) && near(pm.stats().budgetAccum, 0.25, 1e-9));
    pm.reset();
    check('풀: reset 이 종류별 잔여도 0으로', pm.stats().budgetAccumByKind.every((v) => v === 0) && pm.stats().budgetAccum === 0);
  }

  /* 링 버퍼 오버플로우 · 재사용 · 누수 0 */
  {
    const p = createGpuParticlePool(THREE, { capacity: 512, seed: 9, autoThrottle: false });
    const arrRefs = Object.keys(p.attributes).map((k) => p.attributes[k].array);
    const attrCountBefore = Object.keys(p.geometry.attributes).length;
    for (let i = 0; i < 13; i += 1) p.emit('flameEmbers', i, 1, 0, { count: 50 }); // 650개
    const s = p.stats();
    check('풀: 650 스폰 → head = 650 % 512 = 138', s.spawned === 650 && s.head === 138);
    check('풀: 가득 찬 뒤 138개는 살아있는 슬롯 덮어쓰기', s.overwrites === 138);
    check('풀: 링 재사용 — 배열 참조·길이·어트리뷰트 수 불변', Object.keys(p.attributes).every((k, i) => p.attributes[k].array === arrRefs[i] && p.attributes[k].array.length === arrRefs[i].length)
      && Object.keys(p.geometry.attributes).length === attrCountBefore && p.mesh.count === 512 && p.mesh.children.length === 0);
    // 살아있는 수: update(0.1) → flameEmbers life 0.55~1.15 이므로 전부 생존 → 512 상한
    check('풀: update(0.1) 살아있는 수 = capacity 512', p.update(0.1) === 512 && p.getAliveCount() === 512);
    // 수명 소멸: 1.3초 뒤 전부 사망
    for (let i = 0; i < 5; i += 1) p.update(0.25);
    check('풀: 1.35s 뒤 flameEmbers 전부 소멸 → alive 0', p.getAliveCount() === 0 && near(p.getTime(), 1.35, 1e-6));
    check('풀: NaN/음수 dt 무시', p.update(NaN) === 0 && p.update(-1) === 0 && near(p.getTime(), 1.35, 1e-6));
    p.emit('swordSparks', 0, 1, 0, { count: 10 });
    check('풀: 스폰 직후 update(0.1) → swordSparks 10 생존', p.update(0.1) === 10);
    p.update(0.5); // dt 0.5 → 0.25 클램프
    check('풀: dt 0.25 클램프', near(p.getTime(), 1.35 + 0.1 + 0.25, 1e-6));
    p.update(0.1);
    check('풀: swordSparks 최대 수명 0.42 경과 후 alive 0', p.getAliveCount() === 0);
    p.reset();
    check('풀: reset — 전 버퍼/통계 0', p.stats().head === 0 && p.stats().spawned === 0 && p.stats().alive === 0 && p.getTime() === 0 && p.uniforms.uTime.value === 0
      && Object.keys(p.attributes).every((k) => p.attributes[k].array.every((v) => v === 0)));
  }

  /* autoThrottle — p95 저하 시 자동 100→50→25% */
  {
    const p = createGpuParticlePool(THREE, { capacity: 512, seed: 2 }); // autoThrottle 기본 true
    check('풀: autoThrottle 기본 true', p.stats().autoThrottle === true);
    for (let i = 0; i < 58; i += 1) p.update(0.04);
    check('풀: 느린 프레임 58회 → 아직 1', p.getBudgetScale() === 1);
    p.update(0.04);
    check('풀: 59회 → 0.5 자동 강하', p.getBudgetScale() === 0.5);
    for (let i = 0; i < 30; i += 1) p.update(0.04);
    check('풀: 89회 → 0.25 자동 강하', p.getBudgetScale() === 0.25 && p.stats().governor.downgrades === 2);
    const n = p.emit('goddessGold', 0, 1, 0, { count: 8 });
    check('풀: 25% 자동 적용 후 emit count 8 → 2 스폰', n === 2);
    let frames = 0;
    while (p.getBudgetScale() < 1 && frames < 400) { p.update(0.008); frames += 1; }
    check('풀: 빠른 프레임 → 자동 복구 1', p.getBudgetScale() === 1 && frames > 0, `frames=${frames}`);
    const p2 = createGpuParticlePool(THREE, { capacity: 512, seed: 2, autoThrottle: false });
    for (let i = 0; i < 120; i += 1) p2.update(0.04);
    check('풀: autoThrottle false → 프레임 저하에도 1 유지', p2.getBudgetScale() === 1);
    check('풀: reportFrameTime 수동 API — autoThrottle false 는 무시', p2.reportFrameTime(40) === 1);
  }

  /* dispose 멱등 */
  {
    const parent = fakeParent();
    const p = createGpuParticlePool(THREE, { capacity: 512, seed: 1, parent });
    p.emit('hitBlood', 0, 1, 0, { count: 5 });
    check('풀: parent 에 추가', parent.children.length === 1 && parent.children[0] === p.mesh);
    const r1 = p.dispose();
    check('풀: dispose 보고서', r1.disposed === true && r1.geometry === true && r1.material === true && r1.attributes === 7 && r1.removedFromParent === true && r1.spawned === 5);
    check('풀: dispose 후 부모 분리 · 비표시 · uniform 0', parent.children.length === 0 && p.mesh.visible === false && p.uniforms.uTime.value === 0 && p.isDisposed() === true);
    const r2 = p.dispose();
    check('풀: dispose 멱등(동일 보고서 객체)', r2 === r1 && parent.removed === 1);
    check('풀: dispose 후 emit/update 무해', p.emit('hitBlood', 0, 1, 0, { count: 5 }) === 0 && p.update(0.016) === 0 && p.reset() === undefined);
  }
  pool.dispose(); poolA.dispose(); poolB.dispose(); poolC.dispose();
}

/* ════════════════ 6. 잔상 트레일 ════════════════ */
throwsCtor(() => createAfterimageTrail(null), TypeError, '잔상: THREE 없음 → TypeError');
throwsCtor(() => createAfterimageTrail(THREE, { capacity: 17 }), RangeError, '잔상: capacity 17 → RangeError');
throwsCtor(() => createAfterimageTrail(THREE, { capacity: 0 }), RangeError, '잔상: capacity 0 → RangeError');
throwsCtor(() => createAfterimageTrail(THREE, { fresnelPower: 9 }), RangeError, '잔상: fresnelPower 9 → RangeError');
throwsCtor(() => createAfterimageTrail(THREE, { nope: 1 }), TypeError, '잔상: 알 수 없는 옵션 → TypeError');
{
  const parent = fakeParent();
  const trail = createAfterimageTrail(THREE, { parent });
  check('잔상: InstancedMesh 16 · LatheGeometry · ShaderMaterial', trail.mesh instanceof THREE.InstancedMesh && trail.mesh.count === 16 && trail.geometry instanceof THREE.LatheGeometry && trail.material instanceof THREE.ShaderMaterial && parent.children.length === 1);
  check('잔상: material 투명 · depthWrite false · AdditiveBlending', trail.material.transparent === true && trail.material.depthWrite === false && trail.material.blending === THREE.AdditiveBlending);
  check('잔상: uniforms 4종(uTime·프레넬)', trail.uniforms.uTime.value === 0 && near(trail.uniforms.uFresnelPower.value, 2.1) && near(trail.uniforms.uFresnelIntensity.value, 1.35) && near(trail.uniforms.uCoreAlpha.value, 0.14));
  check('잔상: 셰이더에 톤맵·인코딩 청크', trail.material.fragmentShader.includes('#include <tonemapping_fragment>') && trail.material.fragmentShader.includes('#include <encodings_fragment>'));
  check('잔상: 어트리뷰트 aTint(16×3)·aTime(16×4) InstancedBufferAttribute', trail.geometry.attributes.aTint instanceof THREE.InstancedBufferAttribute && trail.geometry.attributes.aTint.array.length === 48
    && trail.geometry.attributes.aTime instanceof THREE.InstancedBufferAttribute && trail.geometry.attributes.aTime.array.length === 64);
  check('잔상: 초기 슬롯 수명 0', trail.geometry.attributes.aTime.array[1] === 0 && trail.getAliveCount() === 0);

  const slot = trail.push({ x: 1, y: 0, z: 2, yaw: 0.5, scale: 1.1, tint: 'boss', life: 0.4 });
  const bossCol = [];
  hexToLinearRGB(AFTERIMAGE_PALETTES.boss, bossCol, 0);
  const tintArr = trail.geometry.attributes.aTint.array;
  const timeArr = trail.geometry.attributes.aTime.array;
  check('잔상: push → 슬롯 0', slot === 0 && trail.stats().pushed === 1 && trail.stats().head === 1);
  check('잔상: aTint = boss 팔레트 선형색', near(tintArr[0], bossCol[0], 1e-6) && near(tintArr[1], bossCol[1], 1e-6) && near(tintArr[2], bossCol[2], 1e-6));
  check('잔상: aTime = [birth 0, life 0.4, seed, opacity 0.85]', timeArr[0] === 0 && near(timeArr[1], 0.4, 1e-6) && timeArr[2] >= 0 && timeArr[2] < 1 && near(timeArr[3], 0.85, 1e-6));
  const matArr = trail.mesh.instanceMatrix.array;
  check('잔상: 인스턴스 행렬 — 이동(1,0,2)·스케일 1.1·yaw 회전', near(matArr[12], 1) && near(matArr[13], 0) && near(matArr[14], 2)
    && near(Math.hypot(matArr[0], matArr[1], matArr[2]), 1.1, 1e-5) && near(Math.hypot(matArr[4], matArr[5], matArr[6]), 1.1, 1e-5)
    && near(matArr[0], Math.cos(0.5) * 1.1, 1e-5) && near(matArr[8], Math.sin(0.5) * 1.1, 1e-5));

  check('잔상: 잘못된 pose → -1', trail.push(null) === -1 && trail.push({ x: NaN, y: 0, z: 0 }) === -1 && trail.push({ x: 0, y: 0, z: 0, tint: 'nope' }) === -1 && trail.push({ x: 0, y: 0, z: 0, opacity: 0 }) === -1);
  check('잔상: rejected 4', trail.stats().rejected === 4);
  const clampSlot = trail.push({ x: 0, y: 0, z: 0, scale: 99, life: 9, opacity: 5 });
  check('잔상: scale/life/opacity 클램프', clampSlot === 1 && near(timeArr[1 * 4 + 1], 1.0) && near(timeArr[1 * 4 + 3], 1.0)
    && near(Math.hypot(matArr[16], matArr[17], matArr[18]), 4, 1e-5));

  // 링버퍼 16 재사용: 18개 더 push → 총 20, head 4, overwrite 4
  for (let i = 0; i < 18; i += 1) trail.push({ x: 10 + i, y: 0, z: 0, tint: 'dash' });
  const s = trail.stats();
  check('잔상: 20 push → head 4 · overwrites 4 (16 링 재사용)', s.pushed === 20 && s.head === 4 && s.overwrites === 4);
  check('잔상: 최고참 슬롯(0)이 15번째 루프 push(x=24)로 덮임', near(trail.mesh.instanceMatrix.array[0 * 16 + 12], 24));
  check('잔상: update(0.01) 살아있는 잔상 16', trail.update(0.01) === 16 && near(trail.uniforms.uTime.value, 0.01));
  // 수명 0.32 → 0.35s 뒤 소멸
  trail.update(0.25); trail.update(0.10);
  check('잔상: 수명 경과 후 alive 0', trail.getAliveCount() === 0 && near(trail.getTime(), 0.36, 1e-6));
  check('잔상: NaN/음수 dt 무시', trail.update(NaN) === 0 && trail.update(-0.1) === 0 && near(trail.getTime(), 0.36, 1e-6));
  trail.clear();
  check('잔상: clear → 수명 0', trail.stats().head === 0 && trail.geometry.attributes.aTime.array.every((v, i) => (i % 4 === 1 ? v === 0 : true)));
  const r1 = trail.dispose();
  check('잔상: dispose 보고서 · 부모 분리 · uniform 0', r1.disposed === true && r1.removedFromParent === true && parent.children.length === 0 && trail.mesh.visible === false
    && trail.uniforms.uTime.value === 0 && trail.uniforms.uFresnelIntensity.value === 0 && trail.isDisposed() === true);
  const r2 = trail.dispose();
  check('잔상: dispose 멱등 · 이후 호출 무해', r2 === r1 && parent.removed === 1 && trail.push({ x: 0, y: 0, z: 0 }) === -1 && trail.update(0.016) === 0);
}

/* ════════════════ 7. 발자국 · 물결 · 스크래치 풀 ════════════════ */
throwsCtor(() => createFootprintPool(null), TypeError, '발자국: THREE 없음 → TypeError');
throwsCtor(() => createFootprintPool(THREE, { capacity: 65 }), RangeError, '발자국: capacity 65 → RangeError');
throwsCtor(() => createFootprintPool(THREE, { capacity: 0 }), RangeError, '발자국: capacity 0 → RangeError');
throwsCtor(() => createFootprintPool(THREE, { nope: 1 }), TypeError, '발자국: 알 수 없는 옵션 → TypeError');
{
  const parent = fakeParent();
  const pool = createFootprintPool(THREE, { parent });
  check('발자국: InstancedMesh 64 · ShaderMaterial', pool.mesh instanceof THREE.InstancedMesh && pool.mesh.count === 64 && pool.material instanceof THREE.ShaderMaterial && parent.children.length === 1);
  check('발자국: material transparent · depthWrite false · polygonOffset(-4/-4)', pool.material.transparent === true && pool.material.depthWrite === false
    && pool.material.polygonOffset === true && pool.material.polygonOffsetFactor === -4 && pool.material.polygonOffsetUnits === -4);
  check('발자국: 지면 쿼드(회전 후 y≈0)', (() => { const pos = pool.geometry.attributes.position.array; for (let i = 1; i < pos.length; i += 3) if (Math.abs(pos[i]) > 1e-6) return false; return true; })());
  check('발자국: 어트리뷰트 aState·aParams(64×4)·aTint(64×3)', pool.geometry.attributes.aState instanceof THREE.InstancedBufferAttribute && pool.geometry.attributes.aState.array.length === 256
    && pool.geometry.attributes.aParams.array.length === 256 && pool.geometry.attributes.aTint.array.length === 192);
  check('발자국: 초기 stats', (() => { const s = pool.stats(); return s.capacity === 64 && s.head === 0 && s.stamps === 0 && s.alive === 0 && s.drawCalls === 1; })());

  const slot0 = pool.stamp('puddle', 2, 0.05, -3, { yaw: 0.3 });
  const st = pool.geometry.attributes.aState.array;
  const pr = pool.geometry.attributes.aParams.array;
  const tn = pool.geometry.attributes.aTint.array;
  const pc = [];
  hexToLinearRGB(FOOTPRINT_DEFAULTS.puddle.color, pc, 0);
  check('발자국: puddle 스탬프 기본값', slot0 === 0 && st[0] === 0 && near(st[1], 1.35) && st[2] === 0 && st[3] >= 0 && st[3] < 1
    && near(pr[0], 1.5) && near(pr[1], 0.72) && near(pr[2], 0.3) && near(tn[0], pc[0], 1e-6) && near(tn[1], pc[1], 1e-6));
  const m = pool.mesh.instanceMatrix.array;
  check('발자국: 인스턴스 행렬 — 위치(2, 0.062, -3)·yaw 0.3', near(m[12], 2) && near(m[13], 0.062, 1e-6) && near(m[14], -3) && near(m[0], Math.cos(0.3), 1e-5) && near(m[8], Math.sin(0.3), 1e-5));
  check('발자국: 잘못된 stamp → -1', pool.stamp('nope', 0, 0, 0) === -1 && pool.stamp('mud', NaN, 0, 0) === -1);
  check('발자국: rejected 2', pool.stats().rejected === 2);
  const s1 = pool.stamp('mud', 1, 0, 1, { size: 99, strength: 0.5, life: 0.01 });
  check('발자국: mud 범위 밖 opts 무시 → 기본 size/life · strength 반영', s1 === 1 && near(pr[1 * 4], 0.42) && near(pr[1 * 4 + 1], 0.5) && near(st[1 * 4 + 1], 6.0) && st[1 * 4 + 2] === 1);
  const s2 = pool.stamp('scratch', 0, 0, 0, { size: 0.8, strength: 0.9, life: 3 });
  check('발자국: scratch opts 반영', s2 === 2 && near(pr[2 * 4], 0.8) && near(pr[2 * 4 + 1], 0.9) && near(st[2 * 4 + 1], 3) && st[2 * 4 + 2] === 2);

  check('발자국: footstep surface 매핑', pool.footstep(0, 0, 0, { surface: 'slate' }) === 3 && pool.stats().byType.puddle === 2);
  check('발자국: footstep wet/rain → puddle · mud/dirt/snow → mud', pool.footstep(0, 0, 0, { surface: 'wet' }) === 4 && pool.footstep(0, 0, 0, { surface: 'mud' }) === 5
    && pool.footstep(0, 0, 0, { surface: 'snow' }) === 6 && pool.stats().byType.mud === 3);
  check('발자국: footstep 미지 surface → 기본 puddle', pool.footstep(0, 0, 0, { surface: 'lava' }) === 7 && pool.stats().byType.puddle === 4);
  check('발자국: ripple/footprint/scratch 헬퍼', pool.ripple(0, 0, 0) === 8 && pool.footprint(0, 0, 0) === 9 && pool.scratch(0, 0, 0) === 10
    && pool.stats().byType.puddle === 5 && pool.stats().byType.mud === 4 && pool.stats().byType.scratch === 2);

  // 링버퍼 64 재사용: 100 스탬프
  for (let i = 0; i < 89; i += 1) pool.stamp(i % 3 === 0 ? 'puddle' : i % 3 === 1 ? 'mud' : 'scratch', i, 0, 0);
  const s = pool.stats();
  check('발자국: 100 스탬프 → head 36 · overwrites 36 (64 링 재사용)', s.stamps === 100 && s.head === 36 && s.overwrites === 36);
  check('발자국: 모든 속성 유한값', isFiniteArray(st) && isFiniteArray(pr) && isFiniteArray(tn));
  check('발자국: update(0.1) alive 64', pool.update(0.1) === 64 && near(pool.uniforms.uTime.value, 0.1));
  // puddle(1.35s) 소멸 확인을 위해 puddle만 64개 채움
  pool.clear();
  for (let i = 0; i < 64; i += 1) pool.stamp('puddle', i, 0, 0, { life: 1.0 });
  check('발자국: puddle 64개 — t=0.25 생존', pool.update(0.25) === 64);
  for (let i = 0; i < 4; i += 1) pool.update(0.25);
  check('발자국: 수명 경과 후 alive 0', pool.getAliveCount() === 0);
  const tBefore = pool.getTime();
  pool.update(NaN); pool.update(-1);
  check('발자국: NaN/음수 dt 무시', near(pool.getTime(), tBefore, 1e-9) && pool.getAliveCount() === 0);
  const r1 = pool.dispose();
  check('발자국: dispose 보고서 · 부모 분리 · uniform 0', r1.disposed === true && r1.removedFromParent === true && parent.children.length === 0 && pool.mesh.visible === false && pool.uniforms.uTime.value === 0 && pool.isDisposed() === true);
  const r2 = pool.dispose();
  check('발자국: dispose 멱등 · 이후 호출 무해', r2 === r1 && parent.removed === 1 && pool.stamp('mud', 0, 0, 0) === -1 && pool.update(0.016) === 0);
}

/* ════════════════ 8. 제로 할당(zero-GC) — 생성 후 런타임 THREE 할당 0 ════════════════ */
{
  const parent = fakeParent();
  const pool = createGpuParticlePool(TrackedTHREE, { capacity: 1024, seed: 0x77 });
  const trail = createAfterimageTrail(TrackedTHREE, { capacity: 16 });
  const prints = createFootprintPool(TrackedTHREE, { capacity: 64 });
  const before = allocCount.n;
  check('zero-alloc: 생성 단계에서 THREE 할당 발생(양성 대조)', before > 10);
  const opts = { count: 16, dir: { x: 0, y: 1, z: 0 }, power: 1, radius: 0.2, groundY: 0 };
  const pose = { x: 0, y: 0, z: 0, yaw: 0, scale: 1, tint: 'dash' };
  const stampOpts = { yaw: 0.1, size: 1, strength: 0.8, life: 1 };
  for (let f = 0; f < 120; f += 1) {
    for (let k = 0; k < PARTICLE_KINDS.length; k += 1) pool.emit(PARTICLE_KINDS[k], f * 0.01, 0.5, 0, opts);
    pool.update(1 / 60);
    if (f % 4 === 0) trail.push(pose);
    trail.update(1 / 60);
    prints.stamp(f % 3 === 0 ? 'puddle' : f % 3 === 1 ? 'mud' : 'scratch', f * 0.1, 0, 0, stampOpts);
    prints.footstep(f * 0.1, 0, 1, { surface: 'mud' });
    prints.update(1 / 60);
    pool.setBudgetScale(f % 2 === 0 ? 0.5 : 1);
  }
  check('zero-alloc: 스폰·push·stamp·update 120프레임 THREE 할당 0', allocCount.n === before, `alloc delta=${allocCount.n - before}`);
  check('zero-alloc: 버퍼 참조 불변', pool.attributes.aOrigin.array.length === 1024 * 3 && trail.geometry.attributes.aTime.array.length === 64 && prints.geometry.attributes.aState.array.length === 256);
  pool.dispose(); trail.dispose(); prints.dispose();
}

/* ════════════════ 9. 통합 시나리오 — 혼합 스폰 후 유한값·카운트 정합 ════════════════ */
{
  const parent = fakeParent();
  const pool = createGpuParticlePool(THREE, { capacity: 1024, seed: 0x4242, parent });
  const trail = createAfterimageTrail(THREE, { parent });
  const prints = createFootprintPool(THREE, { parent });
  const dir = { x: 0.3, y: 0.6, z: 1 };
  for (let f = 0; f < 90; f += 1) {
    if (f % 6 === 0) pool.emit('swordSparks', 0, 1, 0, { dir, power: 1.3 });
    if (f % 9 === 0) pool.emit('flameEmbers', 1, 0.2, 1);
    if (f % 11 === 0) pool.emit('iceShards', -1, 1, 0.5);
    if (f % 13 === 0) pool.emit('magicScatter', 0.5, 1.1, -0.5);
    if (f % 7 === 0) pool.emit('hitBlood', 0, 1, 0, { dir: { x: -1, y: 0.2, z: 0 } });
    if (f % 3 === 0) pool.emit('footDust', 0, 0.05, 0.2, { count: 4 });
    if (f % 15 === 0) pool.emit('goddessGold', 0, 0.3, 0);
    if (f % 2 === 0) pool.emit('weatherSplash', (f % 10) * 0.2, 0.02, 0.5);
    if (f === 10 || f === 16 || f === 22) trail.push({ x: f * 0.1, y: 0, z: 0, yaw: f * 0.2, tint: 'dash' });
    if (f % 4 === 0) prints.footstep(f * 0.05, 0, 0.2, { surface: f % 8 === 0 ? 'mud' : 'slate', yaw: 0.2 });
    if (f === 40) prints.scratch(0, 0, 0, { yaw: 1.1 });
    pool.update(1 / 60); trail.update(1 / 60); prints.update(1 / 60);
  }
  const s = pool.stats();
  check('통합: 90프레임 혼합 스폰 — spawned > 300 · alive ≤ 1024', s.spawned > 300 && s.alive > 0 && s.alive <= 1024, `spawned=${s.spawned} alive=${s.alive}`);
  check('통합: 8종 모두 스폰 카운트 기록', s.kinds.every((v) => v > 0), s.kinds.join(','));
  check('통합: kinds 합 = spawned', s.kinds.reduce((a, b) => a + b, 0) === s.spawned);
  check('통합: 모든 파티클 어트리뷰트 유한값', Object.keys(pool.attributes).every((k) => isFiniteArray(pool.attributes[k].array)));
  check('통합: 잔상 pushed 3 · 발자국 stamps 24 (footstep 23 + scratch 1)', trail.stats().pushed === 3 && prints.stats().stamps === 24, `trail=${trail.stats().pushed} prints=${prints.stats().stamps}`);
  check('통합: 부모에 3개 메시만', parent.children.length === 3);
  const rep = [pool.dispose(), trail.dispose(), prints.dispose()];
  check('통합: dispose 후 부모 비움 · 멱등', parent.children.length === 0 && rep.every((r) => r.disposed === true) && pool.dispose() === rep[0] && trail.dispose() === rep[1] && prints.dispose() === rep[2]);
}

console.log('----------------------------------------------------------------');
console.log(`PASS ${pass} / FAIL ${fail}`);
if (fail > 0) { console.log('FAILURES:'); failures.forEach((f) => console.log(' - ' + f)); }
console.log(fail === 0 ? '✅ QA OK — darkchoco_gpu_particles_v48' : '❌ QA FAIL');
process.exit(fail === 0 ? 0 : 1);
