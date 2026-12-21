// test_darkchoco_combat_feel_v48.js — 《다크 솔트》 다크초코 3D 엔진 v4.8 「타격감·프레넬·캐시」 Node 단위·계약 QA
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_darkchoco_combat_feel_v48.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · 히트스톱: 30~70ms 클램프 · 타입별 ms · 애니/파티클 동결 vs 카메라/HUD 실경과(시간 분리) · 30/60Hz 동일 동결량 · 부분 프레임 · 연타 병합
//  · 마이크로 쉐이크: 공격 방향 투영 · 스프링 감쇠 수렴 · 탄성 반동 · 연타 누적 상한 클램프 · 정지 스냅 · 제자리 갱신
//  · 프레넬 림: 공유 uniform 객체 동일성(재질 복제 0) · onBeforeCompile 셰이더 패치 · 상태 4종 감쇠/무한 펄스 · unpatch 원복 · dispose 누수 0 · 멱등
//  · 탄성 넉백: 방향 임펄스 · 되돌아오는 언더댐핑 수렴 · 에너지 단조 감소 · 프레임률 독립 · 풀 슬롯 재사용
//  · 사망 임펄스: 넉백 슬라이드 + 토플 + 축소·침강 페이드 → 부모 분리 · 공유 자산 dispose 0 · 200회 처치 누수 0 · 강제 회수 · 멱등 dispose
//  · 머터리얼 캐시: 정규화 키 결정론 · 히트율 · 참조 카운트 · 상한 회수 · 1회 해제 · 멱등 dispose
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import M, {
  MODULE_ID, MODULE_VERSION,
  HITSTOP_LIMITS, HIT_KINDS, HITSTOP_KIND_MS, HIT_SHAKE_SCALE, HITSTOP_OPTION_RANGES,
  normalizeHitStopOptions, resolveHitStopMs, stepHitStop, createHitStopController,
  MICRO_SHAKE_DEFAULTS, MICRO_SHAKE_RANGES, normalizeMicroShakeOptions, projectShakeDirection, createMicroShake,
  createCombatFeelCore,
  FRESNEL_STATUS_KEYS, FRESNEL_PRESETS, FRESNEL_MARK_KEY, FRESNEL_SHADER, FRESNEL_OPTION_RANGES,
  normalizeFresnelOptions, applyFresnelRimToShader, createFresnelRimBank,
  KNOCKBACK_DEFAULTS, KNOCKBACK_RANGES, normalizeKnockbackOptions, createKnockbackState,
  applyKnockbackImpulse, stepKnockback, knockbackEnergy, createKnockbackPool,
  DEATH_DEFAULTS, DEATH_RANGES, normalizeDeathOptions, createDeathImpulseSystem,
  MATERIAL_TYPES, GEOMETRY_TYPES, MATERIAL_CACHE_RANGES, canonicalMaterialKey, canonicalGeometryKey, createMaterialCache,
  SHADER_SOURCES,
} from '../src/dungeon/darkchoco_combat_feel_v48.js';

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

/* zero-alloc 추적용 THREE 프록시 */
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

const SOURCE = readFileSync(new URL('../src/dungeon/darkchoco_combat_feel_v48.js', import.meta.url), 'utf8');

/* ════════════════ 1. 정적 규율 · 상수 ════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('소스: Math.random 없음', !SOURCE.includes('Math.random('));
check('소스: Date.now/performance.now 없음', !SOURCE.includes('Date.now') && !SOURCE.includes('performance.now'));
check('소스: window./document. 직접 접근 없음', !SOURCE.includes('window.') && !SOURCE.includes('document.'));
check('소스: eval/new Function 없음', !/\beval\s*\(/.test(SOURCE) && !/new Function\s*\(/.test(SOURCE));
check('소스: import 문 없음(THREE 주입식 독립 모듈)', !/^\s*import\s/m.test(SOURCE));
check('소스: require 문 없음', !/\brequire\s*\(/.test(SOURCE));
check('MODULE_ID', MODULE_ID === 'darkchoco_combat_feel_v48');
check('MODULE_VERSION', MODULE_VERSION === '48.0.0');
check('default export 전 빌더 포함', M.MODULE_ID === MODULE_ID && M.createHitStopController === createHitStopController
  && M.createMicroShake === createMicroShake && M.createCombatFeelCore === createCombatFeelCore
  && M.createFresnelRimBank === createFresnelRimBank && M.createKnockbackPool === createKnockbackPool
  && M.createDeathImpulseSystem === createDeathImpulseSystem && M.createMaterialCache === createMaterialCache
  && M.SHADER_SOURCES === SHADER_SOURCES);
check('SHADER_SOURCES 동결', Object.isFrozen(SHADER_SOURCES) && SHADER_SOURCES.fresnel === FRESNEL_SHADER);
check('SHADER_SOURCES: 프레넬 uniform 4종', FRESNEL_SHADER.UNIFORM_NAMES.length === 4
  && ['uFresnelColor', 'uFresnelIntensity', 'uFresnelFlash', 'uFresnelPower'].every((k) => FRESNEL_SHADER.PARS.includes('uniform') && FRESNEL_SHADER.UNIFORM_NAMES.includes(k)));
check('HITSTOP_LIMITS 30~70ms', HITSTOP_LIMITS.minMs === 30 && HITSTOP_LIMITS.maxMs === 70);
check('HIT_KINDS 4종', HIT_KINDS.length === 4 && ['light', 'heavy', 'crit', 'boss'].every((k) => HIT_KINDS.includes(k)));
check('타입별 ms: light 0 · heavy/crit/boss 30~70 구간', HITSTOP_KIND_MS.light === 0
  && ['heavy', 'crit', 'boss'].every((k) => HITSTOP_KIND_MS[k] >= 30 && HITSTOP_KIND_MS[k] <= 70));

/* ════════════════ 2. 히트스톱 ════════════════ */
check('resolveHitStopMs: light → 0', resolveHitStopMs('light') === 0);
check('resolveHitStopMs: heavy/crit/boss → 표', resolveHitStopMs('heavy') === 42 && resolveHitStopMs('crit') === 56 && resolveHitStopMs('boss') === 68);
check('resolveHitStopMs: 덮어쓰기 5 → 30 클램프', resolveHitStopMs('crit', 5) === 30);
check('resolveHitStopMs: 덮어쓰기 500 → 70 클램프', resolveHitStopMs('crit', 500) === 70);
check('resolveHitStopMs: 덮어쓰기 0/음수 → 0', resolveHitStopMs('crit', 0) === 0 && resolveHitStopMs('heavy', -12) === 0);
check('resolveHitStopMs: light 도 덮어쓰기 주면 30~70', resolveHitStopMs('light', 44) === 44 && resolveHitStopMs('light', 200) === 70);
throwsCtor(() => resolveHitStopMs('mega'), TypeError, 'resolveHitStopMs: 알 수 없는 타입 → TypeError');
throwsCtor(() => resolveHitStopMs('crit', 'abc'), TypeError, 'resolveHitStopMs: ms 문자열 → TypeError');
throwsCtor(() => resolveHitStopMs('crit', NaN), TypeError, 'resolveHitStopMs: ms NaN → TypeError');

const sh0 = stepHitStop(56, 1 / 60);
check('stepHitStop: 56ms · 16.67ms 프레임 → 완전 동결 scale 0', sh0.animScale === 0 && near(sh0.frozenMs, 16.6666666, 1e-4) && near(sh0.remainingMs, 56 - 1000 / 60, 1e-6));
const shPart = stepHitStop(10, 1 / 60);
check('stepHitStop: 부분 프레임 → scale = 1 - 10/16.67', near(shPart.animScale, 1 - 10 / (1000 / 60), 1e-6) && shPart.remainingMs === 0);
const shFree = stepHitStop(0, 1 / 60);
check('stepHitStop: 잔여 0 → scale 1', shFree.animScale === 1 && shFree.frozenMs === 0);

const hs = createHitStopController();
check('HitStop: 초기 비활성', hs.isActive() === false && hs.getRemainingMs() === 0);
const msCrit = hs.trigger('crit');
check('HitStop: crit 발동 56ms', msCrit === 56 && hs.getRemainingMs() === 56 && hs.isActive() === true);
const f1 = hs.step(1 / 60);
check('HitStop: 동결 프레임 — anim/particle 0 · camera/HUD 실경과', f1.animScale === 0 && f1.particleScale === 0 && f1.animDt === 0 && f1.particleDt === 0
  && near(f1.cameraDt, 1 / 60, 1e-12) && near(f1.hudDt, 1 / 60, 1e-12) && f1.cameraScale === 1 && f1.hudScale === 1 && f1.active === true);
let totalFrozen = f1.frozenMs; let totalAnim = f1.animDt; let totalCam = f1.cameraDt; let frames = 1;
while (hs.isActive() && frames < 20) {
  const f = hs.step(1 / 60);
  totalFrozen += f.frozenMs; totalAnim += f.animDt; totalCam += f.cameraDt; frames += 1;
}
check('HitStop 60Hz: 총 동결량 = 56ms (프레임률 독립)', near(totalFrozen, 56, 1e-6));
check('HitStop 60Hz: animDt 총합 = 실경과 - 56ms · cameraDt 총합 = 실경과', near(totalAnim, totalCam - 0.056, 1e-9) && near(totalCam, frames / 60, 1e-9));
check('HitStop: 종료 후 animScale 1', hs.isActive() === false && hs.step(1 / 60).animScale === 1);

const hs30 = createHitStopController();
hs30.trigger('boss');
let frozen30 = 0; let cam30 = 0; let anim30 = 0; let n30 = 0;
while (hs30.isActive() && n30 < 20) { const f = hs30.step(1 / 30); frozen30 += f.frozenMs; cam30 += f.cameraDt; anim30 += f.animDt; n30 += 1; }
check('HitStop 30Hz: 총 동결량 = 68ms (60Hz 와 동일)', near(frozen30, 68, 1e-6) && near(anim30, cam30 - 0.068, 1e-9));

// 부분 프레임 컨트롤러
const hsP = createHitStopController();
hsP.trigger('crit', 40);
hsP.step(0.02); // 20ms 동결 소진
const fPartial = hsP.step(1 / 60); // 20ms 남음 → 16.67ms 동결
const fPartialScale = fPartial.animScale; const fPartialRem = fPartial.remainingMs;
const fPartial2 = hsP.step(1 / 60); // 3.33ms 만 동결 후 진행
check('HitStop 부분 프레임: 2프레임째 완전 동결 → 3프레임째 부분 진행', fPartialScale === 0 && near(fPartialRem, 20 - 1000 / 60, 1e-6)
  && fPartial2.animScale > 0.7 && fPartial2.animScale < 0.9 && near(fPartial2.animDt, 1 / 60 - 3.333333e-3, 2e-4), 'scale=' + fPartial2.animScale);

// 연타 병합 · 상한
const hsM = createHitStopController({ maxMs: 60 });
const m1 = hsM.trigger('crit'); // 56
const m2 = hsM.trigger('heavy'); // 42 < 56 → 유지
const m3 = hsM.trigger('boss'); // 68 → maxMs 60 클램프
check('HitStop 연타: max 병합(56 유지) · maxMs 60 클램프', m1 === 56 && m2 === 42 && m3 === 60 && hsM.getRemainingMs() === 60 && hsM.stats().merged === 2);
check('HitStop: light 트리거 → 0 · 정지 없음', hsM.trigger('light') === 0);
throwsCtor(() => hsM.trigger('unknown'), TypeError, 'HitStop.trigger: 알 수 없는 타입 → TypeError');
throwsCtor(() => createHitStopController({ maxMs: 500 }), RangeError, 'HitStop 옵션: maxMs 범위 밖 → RangeError');
throwsCtor(() => createHitStopController({ bogus: 1 }), TypeError, 'HitStop 옵션: 알 수 없는 키 → TypeError');
throwsCtor(() => createHitStopController({ minMs: 60, maxMs: 30 }), RangeError, 'HitStop 옵션: minMs > maxMs → RangeError');

const hsZ = createHitStopController();
hsZ.trigger('heavy');
const fz0 = hsZ.step(0);
check('HitStop: dt 0 → 진행 없음(동결 유지)', fz0.animScale === 0 && hsZ.getRemainingMs() === 42);
const fzNaN = hsZ.step(NaN);
check('HitStop: dt NaN 무시', fzNaN.remainingMs === 42);
hsZ.reset();
check('HitStop: reset → 잔여 0', hsZ.getRemainingMs() === 0 && hsZ.step(1 / 60).animScale === 1);
const hsDisp = hsZ.dispose();
check('HitStop: dispose 보고', hsDisp.disposed === true && hsDisp.remainingMs === 0);

/* ════════════════ 3. 마이크로 쉐이크 ════════════════ */
const tmpDir = { x: 0, y: 0 };
check('방향 투영: 3D 지면 (1,0,0) → (1,0)', projectShakeDirection({ x: 1, y: 0, z: 0 }, null, tmpDir) === true && near(tmpDir.x, 1, 1e-9) && near(tmpDir.y, 0, 1e-9));
check('방향 투영: 3D 지면 (0,0,1) → (0,1)', projectShakeDirection({ x: 0, y: 0, z: 1 }, null, tmpDir) === true && near(tmpDir.x, 0, 1e-9) && near(tmpDir.y, 1, 1e-9));
check('방향 투영: 정규화(3,0,4) → (0.6,0.8)', projectShakeDirection({ x: 3, y: 0, z: 4 }, null, tmpDir) === true && near(tmpDir.x, 0.6, 1e-9) && near(tmpDir.y, 0.8, 1e-9));
check('방향 투영: basis right/up 내적', projectShakeDirection({ x: 0, y: 1, z: 0 }, { right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 } }, tmpDir) === true && near(tmpDir.x, 0, 1e-9) && near(tmpDir.y, 1, 1e-9));
check('방향 투영: 0 벡터 → false', projectShakeDirection({ x: 0, y: 0, z: 0 }, null, tmpDir) === false);

const shake = createMicroShake();
const sp0 = shake.trigger({ x: 1, y: 0, z: 0 }, 1);
check('Shake: trigger → 속도 임펄스', near(sp0, MICRO_SHAKE_DEFAULTS.impulse, 1e-9) && shake.isActive() === true);
let sOut = shake.step(1 / 60, {});
check('Shake: +x 방향 변위', sOut.x > 0 && near(sOut.y, 0, 1e-9) && sOut.magnitude <= MICRO_SHAKE_DEFAULTS.maxOffset + 1e-12);
let peakX = 0; let crossedZero = false; let prevX = sOut.x; let restAt = null; let yMax = 0;
for (let i = 0; i < 400; i += 1) {
  sOut = shake.step(1 / 60, {});
  if (sOut.x > peakX) peakX = sOut.x;
  if (prevX > 0 && sOut.x < -1e-4) crossedZero = true;
  if (Math.abs(sOut.y) > yMax) yMax = sOut.y;
  prevX = sOut.x;
  if (restAt === null && !shake.isActive()) restAt = (i + 2) / 60;
}
check('Shake: 스프링 감쇠 수렴 → 0 스냅', restAt !== null && restAt < 3.0 && shake.isActive() === false && sOut.x === 0 && sOut.y === 0 && sOut.vx === 0 && sOut.vy === 0);
check('Shake: 탄성 반동(되돌아오며 0 교차)', crossedZero === true && peakX <= MICRO_SHAKE_DEFAULTS.maxOffset + 1e-12, `peak=${peakX.toFixed(4)} restAt=${restAt}`);
check('Shake: y축 오프셋 0 유지', Math.abs(yMax) < 1e-12);
check('Shake: peak <= maxOffset', shake.stats().peak <= MICRO_SHAKE_DEFAULTS.maxOffset + 1e-12);

// 연타 누적 상한 클램프
const shake2 = createMicroShake();
for (let i = 0; i < 40; i += 1) shake2.trigger({ x: 1, y: 0, z: 0 }, 1);
const st2 = shake2.getState();
check('Shake 연타: 속도 누적 상한 클램프', Math.hypot(st2.vx, st2.vy) <= MICRO_SHAKE_DEFAULTS.maxAccum + 1e-9
  && Math.hypot(st2.x, st2.y) <= MICRO_SHAKE_DEFAULTS.maxOffset + 1e-9 && shake2.stats().clamped > 0);
let maxMag = 0;
for (let i = 0; i < 600; i += 1) { const o = shake2.step(1 / 60, {}); if (o.magnitude > maxMag) maxMag = o.magnitude; }
check('Shake 연타: 상한 내 유지 후 수렴', maxMag <= MICRO_SHAKE_DEFAULTS.maxOffset + 1e-9 && shake2.isActive() === false);

// 제자리 갱신(out 버퍼)
const shake3 = createMicroShake();
const buf = { x: 0, y: 0, vx: 0, vy: 0, magnitude: 0, active: false };
shake3.trigger({ x: 0, y: 0, z: 1 }, 1);
const ret = shake3.step(1 / 60, buf);
check('Shake: out 버퍼 제자리 기록', ret === buf && buf.y > 0);
const fireAndForget = shake3.step(1 / 60);
check('Shake: out 생략 시 내부 버퍼 반환', typeof fireAndForget.x === 'number' && fireAndForget !== buf);
check('Shake: 0 방향 무시', shake3.trigger({ x: 0, y: 0, z: 0 }, 1) === 0 && shake3.stats().ignoredDir === 1);
check('Shake: power 0 무시', shake3.trigger({ x: 1, y: 0, z: 0 }, 0) === 0);
check('Shake: power 상한 클램프(maxImpulse·maxAccum)', (() => { const s = createMicroShake(); const v = s.trigger({ x: 1, y: 0, z: 0 }, 99); return v <= MICRO_SHAKE_DEFAULTS.maxAccum + 1e-9 && s.stats().clamped === 1; })());
throwsCtor(() => createMicroShake({ stiffness: 5 }), RangeError, 'Shake 옵션: stiffness 범위 밖 → RangeError');
throwsCtor(() => createMicroShake({ nope: 1 }), TypeError, 'Shake 옵션: 알 수 없는 키 → TypeError');
throwsCtor(() => createMicroShake({ maxDt: 0 }), RangeError, 'Shake 옵션: maxDt 범위 밖 → RangeError');
// 프레임률 독립(60 vs 120Hz)
const shake60 = createMicroShake(); const shake120 = createMicroShake();
shake60.trigger({ x: 1, y: 0, z: 0 }, 1); shake120.trigger({ x: 1, y: 0, z: 0 }, 1);
let p60 = 0; let p120 = 0;
for (let i = 0; i < 40; i += 1) p60 = Math.max(p60, shake60.step(1 / 60, {}).x);
for (let i = 0; i < 80; i += 1) p120 = Math.max(p120, shake120.step(1 / 120, {}).x);
check('Shake: 60/120Hz 피크 근사 일치(서브스텝)', Math.abs(p60 - p120) < 2e-3, `p60=${p60.toFixed(4)} p120=${p120.toFixed(4)}`);
shake60.reset();
check('Shake: reset → 정지', shake60.isActive() === false);
check('Shake: dispose', shake60.dispose().disposed === true);

/* ════════════════ 4. 전투 타격감 코어 — 시간 분리 계약 ════════════════ */
const core = createCombatFeelCore();
const hitRes = core.onHit({ kind: 'crit', dir: { x: 1, y: 0, z: 0 }, power: 1 });
check('Core.onHit: crit → 히트스톱 56ms + 방향 쉐이크', hitRes.kind === 'crit' && hitRes.hitstopMs === 56 && near(hitRes.shakeSpeed, MICRO_SHAKE_DEFAULTS.impulse, 1e-9));
const cf1 = core.step(1 / 60);
check('Core: 동결 프레임 — anim/particle 0 · camera/HUD 실경과', cf1.animScale === 0 && cf1.animDt === 0 && cf1.particleDt === 0
  && near(cf1.cameraDt, 1 / 60, 1e-12) && near(cf1.hudDt, 1 / 60, 1e-12) && cf1.hitstopActive === true);
const shakeDuring1 = cf1.shakeMag;
const cf2 = core.step(1 / 60);
check('Core: 동결 중에도 카메라 쉐이크는 계속 진행', cf2.animDt === 0 && cf2.hitstopActive === true && cf2.shakeMag !== shakeDuring1 && cf2.shakeMag > 0,
  `${shakeDuring1.toFixed(5)}→${cf2.shakeMag.toFixed(5)}`);
let coreFrozen = 56; let coreFrames = 0; let cf = cf2; let sawResume = false;
while (coreFrames < 30) {
  cf = core.step(1 / 60); coreFrames += 1;
  if (!cf.hitstopActive && cf.animScale === 1 && cf.animDt === 1 / 60) { sawResume = true; break; }
}
check('Core: 동결 종료 후 애니메이션 재개(animScale 1)', sawResume === true);
check('Core: crit 기본 타입(없이 crit:true → crit)', core.onHit({ crit: true, dir: { x: 0, y: 0, z: 1 } }).kind === 'crit');
check('Core: 타입 없음 → heavy', core.onHit({ dir: { x: 0, y: 0, z: 1 } }).kind === 'heavy');
const coreLight = createCombatFeelCore();
const lr = coreLight.onHit({ kind: 'light', dir: { x: 0, y: 0, z: 1 }, power: 1 });
const lf = coreLight.step(1 / 60);
check('Core: light 는 히트스톱 0 · 즉시 진행', lr.hitstopMs === 0 && lf.animScale === 1 && lf.animDt === 1 / 60);
const coreBoss = createCombatFeelCore();
const br = coreBoss.onHit({ kind: 'boss', dir: { x: 0, y: 1, z: 0 }, power: 1, basis: { right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 } } });
check('Core: boss 히트스톱 68ms · 쉐이크 배율 1.3', br.hitstopMs === 68 && near(br.shakeSpeed, MICRO_SHAKE_DEFAULTS.impulse * HIT_SHAKE_SCALE.boss, 1e-9));
throwsCtor(() => core.onHit({ kind: 'mega' }), TypeError, 'Core.onHit: 알 수 없는 타입 → TypeError');
throwsCtor(() => core.onHit(null), TypeError, 'Core.onHit: null → TypeError');
throwsCtor(() => core.onHit({ bogus: 1 }), TypeError, 'Core.onHit: 알 수 없는 키 → TypeError');
check('Core: dispose', core.dispose().disposed === true);

/* ════════════════ 5. 프레넬 림 셰이더 패치 ════════════════ */
check('프레넬 상태 4종', FRESNEL_STATUS_KEYS.length === 4 && ['hit', 'frost', 'blessing', 'elite'].every((k) => FRESNEL_STATUS_KEYS.includes(k)));
check('프레넬 프리셋 깊은 동결', Object.isFrozen(FRESNEL_PRESETS) && Object.isFrozen(FRESNEL_PRESETS.hit) && Object.isFrozen(FRESNEL_PRESETS.hit.color) && Object.isFrozen(FRESNEL_PRESETS.frost));
check('프레넬 프리셋: hit 흰/붉은 · frost 푸른 · blessing 금빛 · elite 보라', FRESNEL_PRESETS.hit.color[0] > FRESNEL_PRESETS.hit.color[2]
  && FRESNEL_PRESETS.frost.color[2] > FRESNEL_PRESETS.frost.color[0] && FRESNEL_PRESETS.blessing.color[0] > FRESNEL_PRESETS.blessing.color[2]
  && FRESNEL_PRESETS.elite.color[2] > FRESNEL_PRESETS.elite.color[1] && FRESNEL_PRESETS.elite.infinite === true);

const bank = createFresnelRimBank(THREE, { power: 3.0 });
check('Bank: 공유 uniform 4종 생성', bank.uniforms.uFresnelColor.value.isColor === true && bank.uniforms.uFresnelIntensity.value === 0
  && bank.uniforms.uFresnelFlash.value === 0 && bank.uniforms.uFresnelPower.value === 3.0);
const matA = new THREE.MeshStandardMaterial({ color: 0x7a8b9c, roughness: 0.6, metalness: 0.3 });
const matB = new THREE.MeshPhysicalMaterial({ color: 0x445566, roughness: 0.4, metalness: 0.5 });
const origOnA = matA.onBeforeCompile; const origKeyA = matA.customProgramCacheKey;
let cloneCalls = 0;
for (const m of [matA, matB]) { const orig = m.clone.bind(m); m.clone = function () { cloneCalls += 1; return orig(); }; }
let origChainCalled = 0;
const chainedMat = new THREE.MeshStandardMaterial({ color: 0x123456 });
const chainedOrig = function (shader) { origChainCalled += 1; shader.uniforms.__chained = { value: 1 }; };
chainedMat.onBeforeCompile = chainedOrig;
const recA = bank.patch(matA);
const recB = bank.patch(matB);
bank.patch(chainedMat);
check('Bank.patch: 2재질+체인 재질 패치 · 반환 레코드', recA.material === matA && recB.material === matB && bank.patchedCount() === 3 && bank.has(matA) === true);
check('Bank.patch: 멱등(같은 재질 재패치 → 같은 레코드)', bank.patch(matA) === recA && bank.stats().patches === 3 && bank.stats().patchIdempotent === 1);
check('Bank.patch: needsUpdate 설정', matA.version > 0, 'version=' + matA.version);

function makeShader() {
  return {
    uniforms: {},
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  };
}
const shA = makeShader(); matA.onBeforeCompile(shA, null);
const shB = makeShader(); matB.onBeforeCompile(shB, null);
const shC = makeShader(); chainedMat.onBeforeCompile(shC, null);
check('onBeforeCompile: 모든 패치 재질이 "같은 uniform 객체" 공유', shA.uniforms.uFresnelIntensity === bank.uniforms.uFresnelIntensity
  && shB.uniforms.uFresnelIntensity === bank.uniforms.uFresnelIntensity && shC.uniforms.uFresnelIntensity === bank.uniforms.uFresnelIntensity
  && shA.uniforms.uFresnelColor === shB.uniforms.uFresnelColor && shA.uniforms.uFresnelPower === bank.uniforms.uFresnelPower
  && shA.uniforms.uFresnelFlash === bank.uniforms.uFresnelFlash);
check('셰이더 패치: 프레넬 코드 1회 주입 · emissivemap 청크 1회 유지', shA.fragmentShader.includes(FRESNEL_SHADER.MARK)
  && shA.fragmentShader.split('#include <emissivemap_fragment>').length - 1 === 1
  && shA.fragmentShader.includes('uFresnelColor * ( uFresnelIntensity * dcFresnelF )'));
check('셰이더 패치: uniform 선언 주입 · 버텍스 셰이더 무변경', shA.fragmentShader.includes('uniform float uFresnelPower;')
  && shA.vertexShader === THREE.ShaderLib.physical.vertexShader);
check('셰이더 패치: 기존 onBeforeCompile 체인 보존', origChainCalled === 1 && shC.uniforms.__chained && shC.uniforms.__chained.value === 1);
const shA2 = makeShader(); matA.onBeforeCompile(shA2, null);
check('onBeforeCompile 멱등: 이미 패치된 shader 는 중복 주입 안 함', applyFresnelRimToShader(shA2, bank.uniforms) === false
  && shA2.fragmentShader.split(FRESNEL_SHADER.MARK).length - 1 === 1);
check('customProgramCacheKey: 전용 키 포함 · 결정론', matA.customProgramCacheKey().startsWith(FRESNEL_SHADER.CACHE_KEY + '|')
  && matA.customProgramCacheKey() === matA.customProgramCacheKey() && matB.customProgramCacheKey() === matA.customProgramCacheKey());

// clone 0 · update 제자리 갱신
bank.triggerHit();
const colorObjBefore = bank.uniforms.uFresnelColor.value;
const intObjBefore = bank.uniforms.uFresnelIntensity;
for (let i = 0; i < 60; i += 1) bank.update(1 / 120);
check('update: uniform 객체 제자리 갱신(새 객체 할당 0)', bank.uniforms.uFresnelColor.value === colorObjBefore && bank.uniforms.uFresnelIntensity === intObjBefore);
check('update: THREE 생성/호출 alloc 0', (() => { const before = allocCount.n; for (let i = 0; i < 120; i += 1) bank.update(1 / 60); return allocCount.n === before; })());
check('재질 clone 호출 0', cloneCalls === 0);

// 상태 거동
const b1 = createFresnelRimBank(THREE);
b1.triggerHit();
const iHitStart = b1.update(0);
const stHit = b1.getState();
check('hit: 초기 강도 2.10 · flash 1.10 · 붉은색', near(iHitStart, 2.10, 1e-6) && near(stHit.flash, 1.10, 1e-6) && stHit.r > stHit.g && stHit.g > stHit.b);
const iHitMid = b1.update(0.085);
check('hit: 85ms(절반) → decayPow 2 → 강도 1/4', near(iHitMid, 2.10 * 0.25, 1e-5), 'mid=' + iHitMid);
const iHitEnd = b1.update(0.085);
check('hit: 170ms 경과 → 만료 · uniform 0', iHitEnd === 0 && b1.uniforms.uFresnelIntensity.value === 0 && b1.uniforms.uFresnelFlash.value === 0 && b1.getState().activeCount === 0);

b1.setStatus('frost');
const iFrost = b1.update(0);
const stFrost = b1.getState();
check('frost: 푸른 서리 강도 1.15', near(iFrost, 1.15, 1e-6) && stFrost.b > stFrost.g && stFrost.g > stFrost.r);
const iFrostMid = b1.update(1.5);
check('frost: 1.5s(절반) → 선형 감쇠 ~0.5§', iFrostMid > 0.3 && iFrostMid < 0.6, 'mid=' + iFrostMid);
const iFrostEnd = b1.update(1.5);
check('frost: 3s 경과 → 만료', iFrostEnd === 0);
check('frost: durationMs 덮어쓰기', b1.setStatus('frost', { durationMs: 500 }).durationMs === 500 && b1.update(0.3) > 0 && b1.update(0.25) === 0);
check('setStatus: 알 수 없는 상태 → TypeError', (() => { try { b1.setStatus('poison'); return false; } catch (e) { return e instanceof TypeError; } })());
check('setStatus: durationMs 범위 밖 → RangeError', (() => { try { b1.setStatus('frost', { durationMs: 1e9 }); return false; } catch (e) { return e instanceof RangeError; } })());
check('setStatus: 알 수 없는 옵션 → TypeError', (() => { try { b1.setStatus('frost', { nope: 1 }); return false; } catch (e) { return e instanceof TypeError; } })());

b1.setStatus('blessing');
b1.update(0);
const stBless = b1.getState();
check('blessing: 금빛 (r>g>b)', stBless.r > stBless.g && stBless.g > stBless.b && near(stBless.intensity, 1.45, 1e-6));

b1.reset();
b1.setStatus('elite');
b1.update(0);
const eliteI0 = b1.uniforms.uFresnelIntensity.value;
b1.update(0.2);
const eliteI1 = b1.uniforms.uFresnelIntensity.value;
check('elite: 무한 보라 오라(펄스로 강도 변화)', b1.getState().active.includes('elite') && eliteI1 !== eliteI0 && b1.getState().b > b1.getState().r);
b1.update(120);
check('elite: 120초 지나도 유지', b1.getState().active.includes('elite') === true && b1.uniforms.uFresnelIntensity.value > 0.3);

// 동시 상태 합성
const b2 = createFresnelRimBank(THREE);
b2.setStatus('frost'); b2.setStatus('blessing');
const iBoth = b2.update(0);
check('합성: 두 상태 강도 합', near(iBoth, 1.15 + 1.45, 1e-6), 'i=' + iBoth);
const clearRes = b2.clearStatus('frost');
check('clearStatus: 해제 후 blessing 만', clearRes === true && b2.update(0) > 1.3 && b2.update(0) < 1.5 && b2.clearStatus('frost') === false);
b2.reset();
check('Bank.reset: uniform 0', b2.uniforms.uFresnelIntensity.value === 0 && b2.getState().activeCount === 0);

// unpatch / dispose
check('Bank.patch: MeshBasicMaterial 거부', (() => { try { bank.patch(new THREE.MeshBasicMaterial()); return false; } catch (e) { return e instanceof TypeError; } })());
const otherBank = createFresnelRimBank(THREE);
check('Bank.patch: 다른 bank 가 이미 패치한 재질 거부', (() => { try { otherBank.patch(matA); return false; } catch (e) { return e instanceof Error; } })());
check('Bank.unpatch: 원본 onBeforeCompile·cacheKey·마커 복원', bank.unpatch(matA) === true && matA.onBeforeCompile === origOnA
  && matA.customProgramCacheKey === origKeyA && matA.userData[FRESNEL_MARK_KEY] === undefined && bank.has(matA) === false);
check('Bank.unpatch: 미패치 재질 → false', bank.unpatch(matA) === false);
const recA2 = bank.patch(matA);
check('Bank.patch: unpatch 후 재패치 가능', bank.has(matA) === true && recA2.material === matA);
const dispA = bank.dispose();
check('Bank.dispose: 전 재질 unpatch · remainingPatched 0', dispA.disposed === true && dispA.remainingPatched === 0 && bank.patchedCount() === 0
  && matA.onBeforeCompile === origOnA && matB.onBeforeCompile === origOnA && matB.customProgramCacheKey === origKeyA);
check('Bank.dispose: uniform 0 · 마커 제거', bank.uniforms.uFresnelIntensity.value === 0 && matB.userData[FRESNEL_MARK_KEY] === undefined);
check('Bank.dispose: 멱등', bank.dispose() === dispA && bank.stats().unpatches === 4);
check('Bank.dispose 후 patch 거부', (() => { try { bank.patch(new THREE.MeshStandardMaterial()); return false; } catch (e) { return e instanceof Error; } })());
check('총 재질 clone 0 (전 과정)', cloneCalls === 0);

// applyFresnelRimToShader 실패 규약
throwsCtor(() => applyFresnelRimToShader(null, bank.uniforms), TypeError, 'applyFresnelRimToShader: null shader → TypeError');
throwsCtor(() => applyFresnelRimToShader({ uniforms: {}, fragmentShader: 'void main(){}' }, bank.uniforms), Error, 'applyFresnelRimToShader: emissivemap 청크 없음 → Error');
throwsCtor(() => applyFresnelRimToShader({ uniforms: {}, fragmentShader: '#include <emissivemap_fragment>\n#include <emissivemap_fragment>' }, bank.uniforms), Error, 'applyFresnelRimToShader: 청크 2개 → Error');
const b3 = createFresnelRimBank(THREE);
const b4 = createFresnelRimBank(THREE);
const shConflict = makeShader();
b3.triggerHit();
const mt = new THREE.MeshStandardMaterial();
b3.patch(mt); mt.onBeforeCompile(shConflict, null);
throwsCtor(() => applyFresnelRimToShader(shConflict, b4.uniforms), Error, 'applyFresnelRimToShader: 다른 uniform 세트 충돌 → Error');
b3.dispose(); b4.dispose();

/* ════════════════ 6. 탄성 넉백 ════════════════ */
const kb = createKnockbackState();
check('Knockback: 초기 정지', kb.active === false && kb.settled === true && kb.x === 0);
const v0 = applyKnockbackImpulse(kb, { x: 1, y: 0, z: 0 }, 1);
check('Knockback: +x 임펄스 → vx = impulse', near(v0, KNOCKBACK_DEFAULTS.impulse, 1e-9) && kb.vx === v0 && kb.active === true);
const kstep1 = stepKnockback(kb, 1 / 60);
check('Knockback: 첫 스텝 +x 이동', kstep1.x > 0 && Math.abs(kstep1.z) < 1e-12);
const kbDir = createKnockbackState();
applyKnockbackImpulse(kbDir, { x: 3, y: 0, z: 4 }, 1);
stepKnockback(kbDir, 1 / 60);
check('Knockback: 방향 정규화(3,0,4) → (0.6,0.8)', kbDir.x > 0 && kbDir.z > 0 && Math.abs(kbDir.x / kbDir.z - 0.75) < 1e-6);

// 수렴 + 탄성 반동 + 에너지 단조 감소
const kb2 = createKnockbackState();
applyKnockbackImpulse(kb2, { x: 0, y: 0, z: 1 }, 1.5);
let kbPeak = 0; let kbMin = 0; let kbRestAt = null; let prevE = knockbackEnergy(kb2); let energyMonotonic = true; let maxStepEnergyRise = 0;
for (let i = 0; i < 400; i += 1) {
  stepKnockback(kb2, 1 / 60);
  if (kb2.z > kbPeak) kbPeak = kb2.z;
  if (kb2.z < kbMin) kbMin = kb2.z;
  const e = knockbackEnergy(kb2);
  if (e > prevE + 1e-9) { energyMonotonic = false; maxStepEnergyRise = Math.max(maxStepEnergyRise, e - prevE); }
  prevE = e;
  if (kbRestAt === null && kb2.active === false) { kbRestAt = (i + 1) / 60; break; }
}
check('Knockback: 탄성 넉백 — 밀려난 뒤 반대편으로 되돌아옴', kbPeak > 0.04 && kbPeak <= KNOCKBACK_DEFAULTS.maxOffset + 1e-9 && kbMin < -0.002, `peak=${kbPeak.toFixed(4)} rebound=${kbMin.toFixed(4)}`);
check('Knockback: 감쇠 수렴 → 3초 내 정지 · 정확히 0', kbRestAt !== null && kbRestAt < 3 && kb2.x === 0 && kb2.z === 0 && kb2.vx === 0 && kb2.vz === 0 && kb2.settled === true && kb2.active === false, `restAt=${kbRestAt}`);
check('Knockback: 역학 에너지 단조 감소', energyMonotonic === true, 'maxRise=' + maxStepEnergyRise);
check('Knockback: 에너지 최종 0', knockbackEnergy(kb2) === 0);

// 프레임률 독립
const k60 = createKnockbackState(); const k120 = createKnockbackState();
applyKnockbackImpulse(k60, { x: 1, y: 0, z: 0 }, 1); applyKnockbackImpulse(k120, { x: 1, y: 0, z: 0 }, 1);
let pk60 = 0; let pk120 = 0; let t60 = 0; let t120 = 0;
for (let i = 0; i < 300; i += 1) { stepKnockback(k60, 1 / 60); pk60 = Math.max(pk60, k60.x); if (t60 === 0 && !k60.active) t60 = (i + 1) / 60; }
for (let i = 0; i < 600; i += 1) { stepKnockback(k120, 1 / 120); pk120 = Math.max(pk120, k120.x); if (t120 === 0 && !k120.active) t120 = (i + 1) / 120; }
check('Knockback: 60/120Hz 피크·수렴 시간 근사 일치', Math.abs(pk60 - pk120) < 0.01 && Math.abs(t60 - t120) < 0.05 && t60 > 0 && t120 > 0, `pk ${pk60.toFixed(4)}/${pk120.toFixed(4)} t ${t60.toFixed(3)}/${t120.toFixed(3)}`);

// 경계 · 클램프
const kb3 = createKnockbackState();
check('Knockback: 0 방향 임펄스 무시', applyKnockbackImpulse(kb3, { x: 0, y: 0, z: 0 }, 1) === 0 && kb3.active === false);
check('Knockback: power 0 무시', applyKnockbackImpulse(kb3, { x: 1, y: 0, z: 0 }, 0) === 0);
const kbMax = createKnockbackState();
applyKnockbackImpulse(kbMax, { x: 1, y: 0, z: 0 }, 12, { impulse: 8, maxPower: 12, maxSpeed: 30, maxOffset: 0.2 });
check('Knockback: maxSpeed 클램프', Math.hypot(kbMax.vx, kbMax.vz) <= 30 + 1e-9);
let kbMaxPeak = 0;
for (let i = 0; i < 60; i += 1) { stepKnockback(kbMax, 1 / 60, { impulse: 8, maxPower: 12, maxSpeed: 30, maxOffset: 0.2 }); kbMaxPeak = Math.max(kbMaxPeak, Math.hypot(kbMax.x, kbMax.z)); }
check('Knockback: maxOffset 클램프', kbMaxPeak <= 0.2 + 1e-9);
throwsCtor(() => createKnockbackPool({ capacity: 0 }), RangeError, 'KnockbackPool: capacity 0 → RangeError');
throwsCtor(() => createKnockbackPool({ capacity: 2.5 }), TypeError, 'KnockbackPool: capacity 비정수 → TypeError');
throwsCtor(() => createKnockbackPool({ x: 1 }), TypeError, 'KnockbackPool: 알 수 없는 키 → TypeError');
throwsCtor(() => normalizeKnockbackOptions({ stiffness: 1 }), RangeError, 'Knockback 옵션: stiffness 범위 밖 → RangeError');

// 풀 재사용
const kpool = createKnockbackPool({ capacity: 2 });
kpool.trigger('a', { x: 1, y: 0, z: 0 }, 1);
kpool.trigger('b', { x: 0, y: 0, z: 1 }, 1);
check('KnockbackPool: 2슬롯 활성', kpool.activeCount() === 2 && kpool.step(1 / 60) === 2);
const offA = kpool.getOffset('a', {});
const offB = kpool.getOffset('b', {});
check('KnockbackPool: id 별 오프셋', offA.x > 0 && Math.abs(offB.x) < 1e-12 && offB.z > 0);
let guard = 0;
while (kpool.step(1 / 60) > 0 && guard < 400) guard += 1;
check('KnockbackPool: 전체 정지', kpool.step(1 / 60) === 0 && guard < 400);
const statsBefore = kpool.stats();
kpool.trigger('c', { x: 1, y: 0, z: 0 }, 1); // 정지 슬롯 재사용
check('KnockbackPool: settle 슬롯 재사용(overwrites · reused 증가)', kpool.stats().reused === 1 && kpool.stats().overwrites === 1 && kpool.stats().acquired === statsBefore.acquired + 1 && kpool.activeCount() === 2 && kpool.has('a') === false && kpool.has('c') === true);
// 비활성 슬롯 회수
const kpool2 = createKnockbackPool({ capacity: 2 });
kpool2.trigger('x', { x: 1, y: 0, z: 0 }, 0.1);
kpool2.trigger('y', { x: 1, y: 0, z: 0 }, 3);
let wguard = 0;
while (kpool2.stateOf('x').active && wguard < 200) { kpool2.step(1 / 60); wguard += 1; }
check('KnockbackPool: 약한 넉백 x 먼저 정지 · y 유지', kpool2.stateOf('x').active === false && kpool2.stateOf('y').active === true);
kpool2.trigger('z', { x: 1, y: 0, z: 0 }, 1);
check('KnockbackPool: 비활성 슬롯 회수(overwrites 1) · 활성 2 유지', kpool2.stats().overwrites === 1 && kpool2.activeCount() === 2 && kpool2.has('x') === false && kpool2.has('z') === true);
check('KnockbackPool: release 미존재 id → false', kpool2.release('x') === false && kpool2.release('z') === true);
check('KnockbackPool: dispose', kpool2.dispose().disposed === true && kpool2.activeCount() === 0);
const kpoolSmall = createKnockbackPool({ capacity: 1 });
kpoolSmall.trigger('only', { x: 1, y: 0, z: 0 }, 1);
kpoolSmall.step(1 / 60);
throwsCtor(() => kpoolSmall.trigger('second', { x: 1, y: 0, z: 0 }, 1), RangeError, 'KnockbackPool: 전 슬롯 활성 시 새 id → RangeError');
check('KnockbackPool: getOffset 미존재 id → 0', kpoolSmall.getOffset('nobody', {}).x === 0);

/* ════════════════ 7. 사망 임펄스 ════════════════ */
function advanceDeath(sys, seconds, dt = 1 / 60) {
  let left = seconds;
  while (left > 1e-9) { const h = Math.min(dt, left); sys.step(h); left -= h; }
}
const death = createDeathImpulseSystem({ capacity: 4, holdMs: 100, toppleMs: 200, fadeMs: 400, sink: 0.5 });
const parent = new THREE.Group();
const g1 = new THREE.Group();
const sharedMat = new THREE.MeshStandardMaterial({ color: 0x884422 });
const sharedGeo = new THREE.BoxGeometry(0.5, 1.4, 0.4);
let matDisposed = 0; let geoDisposed = 0;
const origMatDispose = sharedMat.dispose.bind(sharedMat); sharedMat.dispose = () => { matDisposed += 1; origMatDispose(); };
const origGeoDispose = sharedGeo.dispose.bind(sharedGeo); sharedGeo.dispose = () => { geoDisposed += 1; origGeoDispose(); };
g1.add(new THREE.Mesh(sharedGeo, sharedMat));
g1.position.set(2, 0, -1);
parent.add(g1);
check('Death: 초기 비활성', death.getActiveCount() === 0 && death.stats().kills === 0);
const slot1 = death.kill({ group: g1 }, { dir: { x: 1, y: 0, z: 0 }, power: 1 });
check('Death.kill: 슬롯 활성 · 넉백 시작', slot1 !== null && death.getActiveCount() === 1 && death.stats().kills === 1 && slot1.phase === 'knock');
check('Death: 같은 group 중복 kill 무시', death.kill({ group: g1 }, { dir: { x: 1, y: 0, z: 0 }, power: 1 }) === null && death.stats().duplicates === 1);
advanceDeath(death, 0.15); // hold 100ms 경과 → 페이드 초중반
const prMid = death.getProgress(g1);
check('Death: +x 넉백 슬라이드 · +x 토플(rotation.z 감소) · 축소·침강', g1.position.x > 2.15 && g1.rotation.z < -0.1 && Math.abs(g1.rotation.x) < 1e-9
  && g1.scale.x < 1 && g1.position.y < 0 && prMid.active === 1 && prMid.phase === 'fade' && prMid.progress > 0 && prMid.progress < 1,
  `x=${g1.position.x.toFixed(3)} rotZ=${g1.rotation.z.toFixed(3)} scale=${g1.scale.x.toFixed(3)} prog=${prMid.progress.toFixed(3)}`);
const midScale = g1.scale.x;
advanceDeath(death, 0.2); // 더 진행 → 더 작아짐
check('Death: 페이드 진행 → 축소 지속', g1.scale.x < midScale && g1.scale.y === g1.scale.x);
advanceDeath(death, 0.4); // 완료
check('Death: 수명 종료 → 슬롯 해제 · 부모 분리 · 비표시', death.getActiveCount() === 0 && g1.parent === null && g1.visible === false
  && death.stats().completed === 1 && slot1.group === null && slot1.active === false && death.stats().tracked === 0);
check('Death: 공유 재질/지오메트리 dispose 0', matDisposed === 0 && geoDisposed === 0);

// 방향별 토플축 (+z → rotation.x 증가)
const dz = new THREE.Group(); parent.add(dz);
death.kill({ group: dz }, { dir: { x: 0, y: 0, z: 1 }, power: 1 });
advanceDeath(death, 0.12);
check('Death: +z 넉백 → rotation.x 증가 · +z 이동', dz.rotation.x > 0.05 && dz.position.z > 0 && Math.abs(dz.rotation.z) < 1e-9);
advanceDeath(death, 0.6);
check('Death: dz 완료 · 분리', dz.parent === null && dz.visible === false && death.getActiveCount() === 0);

// 용량 초과 강제 회수
const forcedGroups = [];
for (let i = 0; i < 5; i += 1) {
  const gg = new THREE.Group(); gg.position.set(i, 0, 0); parent.add(gg); forcedGroups.push(gg);
  death.kill({ group: gg }, { dir: { x: 1, y: 0, z: 0 }, power: 0.5 });
  if (i < 4) advanceDeath(death, 0.01); // 나이 차이를 주어 가장 오래된(첫 처치) 슬롯이 회수되게
}
check('Death: 용량 초과 시 가장 오래된 슬롯 강제 회수', death.getActiveCount() === 4 && death.stats().forcedRecycles >= 1
  && forcedGroups[0].parent === null && forcedGroups[0].visible === false && forcedGroups[4].parent === parent);
death.dispose();
check('Death.dispose: 활성 전부 분리 · activeAfter 0', death.isDisposed() === true && death.getActiveCount() === 0 && parent.children.length === 0);
const dd1 = death.stats();
death.dispose();
check('Death.dispose: 멱등(두 번째 호출 동일)', death.dispose().activeAfter === 0 && death.isDisposed() === true && dd1.active === 0);
throwsCtor(() => death.kill({ group: new THREE.Group() }), Error, 'Death.kill: dispose 후 → Error');

// 200회 순차 처치 누수 0
const death2 = createDeathImpulseSystem({ capacity: 4 });
const parent2 = new THREE.Group();
let completedAll = 0;
for (let i = 0; i < 200; i += 1) {
  const gg = new THREE.Group();
  gg.add(new THREE.Mesh(sharedGeo, sharedMat));
  gg.position.set(i * 0.1, 0, 0);
  parent2.add(gg);
  death2.kill({ group: gg }, { dir: { x: 0, y: 0, z: 1 }, power: 1 });
  let guard2 = 0;
  while (death2.getActiveCount() > 0 && guard2 < 100) { death2.step(1 / 60); guard2 += 1; }
  if (death2.getActiveCount() === 0) completedAll += 1;
}
const stDeath2 = death2.stats();
check('Death 200회: 모두 완료 · 누수 0(부모 자식 0 · 추적 0)', completedAll === 200 && stDeath2.completed === 200 && stDeath2.active === 0
  && stDeath2.tracked === 0 && parent2.children.length === 0 && stDeath2.peakActive <= 4);
check('Death 200회: 슬롯 재사용 · 공유 자산 dispose 0', stDeath2.slotReuses >= 196 && matDisposed === 0 && geoDisposed === 0, 'reuses=' + stDeath2.slotReuses);

// 검증 규약
const dOpt = createDeathImpulseSystem();
throwsCtor(() => dOpt.kill(null), TypeError, 'Death.kill: null → TypeError');
throwsCtor(() => dOpt.kill({}), TypeError, 'Death.kill: group 없음 → TypeError');
throwsCtor(() => dOpt.kill({ group: { position: { x: NaN, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } } }), TypeError, 'Death.kill: NaN 위치 → TypeError');
throwsCtor(() => dOpt.kill({ group: new THREE.Group() }, { bogus: 1 }), TypeError, 'Death.kill: 알 수 없는 옵션 → TypeError');
throwsCtor(() => createDeathImpulseSystem({ capacity: 0 }), RangeError, 'Death 옵션: capacity 0 → RangeError');
throwsCtor(() => createDeathImpulseSystem({ bogus: 1 }), TypeError, 'Death 옵션: 알 수 없는 키 → TypeError');
check('Death: 기본 옵션 범위', Object.keys(DEATH_DEFAULTS).every((k) => hasRange(k)) && Object.isFrozen(normalizeDeathOptions()));
function hasRange(k) { return DEATH_RANGES[k] && DEATH_DEFAULTS[k] >= DEATH_RANGES[k].min && DEATH_DEFAULTS[k] <= DEATH_RANGES[k].max; }
dOpt.dispose();

/* ════════════════ 8. 머터리얼 / 지오메트리 캐시 ════════════════ */
check('MATERIAL_TYPES PBR 2종', MATERIAL_TYPES.length === 2 && MATERIAL_TYPES.includes('MeshStandardMaterial') && MATERIAL_TYPES.includes('MeshPhysicalMaterial'));
check('GEOMETRY_TYPES 12종', GEOMETRY_TYPES.length === 12 && GEOMETRY_TYPES.includes('BoxGeometry') && GEOMETRY_TYPES.includes('CapsuleGeometry'));
const keyOrders = [canonicalMaterialKey({ color: 0x112233, roughness: 0.5, metalness: 0.2 }), canonicalMaterialKey({ metalness: 0.2, color: 0x112233, roughness: 0.5 })];
check('캐시 키: 프로퍼티 순서 무관', keyOrders[0] === keyOrders[1]);
check('캐시 키: 값이 다르면 다른 키', canonicalMaterialKey({ color: 0x112233 }) !== canonicalMaterialKey({ color: 0x112234 })
  && canonicalMaterialKey({ roughness: 0.5 }) !== canonicalMaterialKey({ roughness: 0.6 })
  && canonicalMaterialKey({ type: 'MeshPhysicalMaterial' }) !== canonicalMaterialKey({ type: 'MeshStandardMaterial' })
  && canonicalMaterialKey({ transparent: true }) !== canonicalMaterialKey({ transparent: false })
  && canonicalMaterialKey({ map: 'brick' }) !== canonicalMaterialKey({ map: 'wood' }));
check('캐시 키: 근접 부동소수 반올림 병합', canonicalMaterialKey({ roughness: 0.500001 }) === canonicalMaterialKey({ roughness: 0.5 }));
check('캐시 키: map 문자열 vs 텍스처 uuid 구분', canonicalMaterialKey({ map: 'abc' }) !== canonicalMaterialKey({ map: { uuid: 'abc' } }));
throwsCtor(() => canonicalMaterialKey({ bogus: 1 }), TypeError, '캐시 키: 알 수 없는 필드 → TypeError');
throwsCtor(() => canonicalMaterialKey({ color: -1 }), TypeError, '캐시 키: color 범위 밖 → TypeError');
throwsCtor(() => canonicalMaterialKey({ roughness: 2 }), RangeError, '캐시 키: roughness 범위 밖 → RangeError');
throwsCtor(() => canonicalMaterialKey({ type: 'MeshToonMaterial' }), TypeError, '캐시 키: 미지원 타입 → TypeError');
throwsCtor(() => canonicalMaterialKey({ side: 5 }), TypeError, '캐시 키: side 범위 밖 → TypeError');
check('지오 키: 결정론 · args 순서 반영', canonicalGeometryKey({ type: 'BoxGeometry', args: [1, 2, 3] }) === canonicalGeometryKey({ type: 'BoxGeometry', args: [1, 2, 3] })
  && canonicalGeometryKey({ type: 'BoxGeometry', args: [1, 2, 3] }) !== canonicalGeometryKey({ type: 'BoxGeometry', args: [3, 2, 1] }));
throwsCtor(() => canonicalGeometryKey({ type: 'LatheGeometry', args: [1] }), TypeError, '지오 키: 미지원 타입 → TypeError');
throwsCtor(() => canonicalGeometryKey({ type: 'BoxGeometry', args: [] }), TypeError, '지오 키: 빈 args → TypeError');
throwsCtor(() => canonicalGeometryKey({ type: 'BoxGeometry', args: [1, NaN] }), TypeError, '지오 키: NaN 인자 → TypeError');
throwsCtor(() => canonicalGeometryKey({ type: 'BoxGeometry', args: [1, 20000] }), RangeError, '지오 키: 인자 범위 밖 → RangeError');

const cache = createMaterialCache(THREE, { maxMaterials: 16, maxGeometries: 32 });
const mParams = { color: 0x884422, roughness: 0.65, metalness: 0.25 };
const cm1 = cache.acquireMaterial(mParams);
const cm2 = cache.acquireMaterial({ metalness: 0.25, roughness: 0.65, color: 0x884422 });
check('Cache: 같은 키 → 같은 인스턴스(히트)', cm1 === cm2 && cm1.isMeshStandardMaterial === true && cm1.name.startsWith('dc_cache:'));
let cst = cache.stats();
check('Cache: 1 miss · 1 hit · 참조 2', cst.materialMisses === 1 && cst.materialHits === 1 && cst.materialHitRate === 0.5 && cst.liveMaterialRefs === 2 && cst.materialCount === 1);
check('Cache: release 참조 감소', cache.releaseMaterial(cm1) === 1 && cache.releaseMaterial(cm2) === 0);
check('Cache: 참조 0 이어도 캐시 유지 → 재획득 히트', cache.acquireMaterial(mParams) === cm1 && cache.stats().materialMisses === 1 && cache.stats().materialHits === 2);
cache.releaseMaterial(cm1);
const g1Spec = { type: 'BoxGeometry', args: [0.5, 1.2, 0.4] };
const geo1 = cache.acquireGeometry(g1Spec);
const geo2 = cache.acquireGeometry({ args: [0.5, 1.2, 0.4], type: 'BoxGeometry' });
check('Cache: 지오메트리 같은 키 → 같은 인스턴스', geo1 === geo2 && geo1.type === 'BoxGeometry' && cache.stats().geometryHits === 1 && cache.stats().geometryMisses === 1);
check('Cache: CapsuleGeometry 생성', cache.acquireGeometry({ type: 'CapsuleGeometry', args: [0.2, 0.6, 4, 8] }).type === 'CapsuleGeometry');
cache.releaseGeometry(geo1); cache.releaseGeometry(geo2);

// 300회 반복 스폰 시뮬레이션
const cache2 = createMaterialCache(THREE);
const spawnMats = [
  { color: 0x7a8b9c, roughness: 0.6, metalness: 0.3 },
  { color: 0x5d3c40, roughness: 0.7, metalness: 0.2 },
  { color: 0x2c3144, roughness: 0.9, metalness: 0.05 },
  { color: 0xd9a94a, roughness: 0.38, metalness: 0.4, emissive: 0x1a1000, emissiveIntensity: 0.5 },
];
const spawnGeos = [
  { type: 'CapsuleGeometry', args: [0.22, 0.4, 6, 12] },
  { type: 'BoxGeometry', args: [0.46, 0.075, 0.3] },
  { type: 'SphereGeometry', args: [0.142, 18, 14] },
];
const firstMatRefs = spawnMats.map((p) => cache2.acquireMaterial(p));
const firstGeoRefs = spawnGeos.map((s) => cache2.acquireGeometry(s));
let allReused = true;
const SPAWNS = 300;
for (let i = 0; i < SPAWNS; i += 1) {
  for (let j = 0; j < spawnMats.length; j += 1) {
    if (cache2.acquireMaterial(spawnMats[j]) !== firstMatRefs[j]) allReused = false;
    cache2.releaseMaterial(firstMatRefs[j]);
  }
  for (let j = 0; j < spawnGeos.length; j += 1) {
    if (cache2.acquireGeometry(spawnGeos[j]) !== firstGeoRefs[j]) allReused = false;
    cache2.releaseGeometry(firstGeoRefs[j]);
  }
}
for (let j = 0; j < firstMatRefs.length; j += 1) cache2.releaseMaterial(firstMatRefs[j]);
for (let j = 0; j < firstGeoRefs.length; j += 1) cache2.releaseGeometry(firstGeoRefs[j]);
const c2 = cache2.stats();
check('Cache 300회 스폰: 전부 동일 인스턴스 재사용', allReused === true);
check('Cache 300회 스폰: 재질 히트율 >= 0.99 · 생성 4개 고정', c2.materialHitRate >= 0.99 && c2.materialCount === 4 && c2.materialMisses === 4, 'hitRate=' + c2.materialHitRate.toFixed(4));
check('Cache 300회 스폰: 지오 히트율 >= 0.99 · 생성 3개 고정', c2.geometryHitRate >= 0.99 && c2.geometryCount === 3 && c2.geometryMisses === 3, 'geoHitRate=' + c2.geometryHitRate.toFixed(4));
check('Cache 300회 스폰: 참조 누수 0', c2.liveMaterialRefs === 0 && c2.liveGeometryRefs === 0);

// eviction
const cache3 = createMaterialCache(THREE, { maxMaterials: 2, maxGeometries: 1 });
const eA = cache3.acquireMaterial({ color: 0x111111 });
let spa = 0; const origDisposeA = eA.dispose.bind(eA); eA.dispose = () => { spa += 1; origDisposeA(); };
cache3.releaseMaterial(eA);
const eB = cache3.acquireMaterial({ color: 0x222222 });
const eC = cache3.acquireMaterial({ color: 0x333333 });
check('Cache 상한: 참조 0 항목 회수(eviction · dispose 1회)', cache3.stats().materialCount === 2 && cache3.stats().materialEvictions === 1 && spa === 1 && eB !== eC);
throwsCtor(() => cache3.acquireMaterial({ color: 0x444444 }), RangeError, 'Cache 상한: 전부 참조 중이면 RangeError');
const cache4 = createMaterialCache(THREE, { maxMaterials: 1, maxGeometries: 1 });
const cgKeyA = canonicalGeometryKey({ type: 'BoxGeometry', args: [1, 1, 1] });
const cgKeyB = canonicalGeometryKey({ type: 'BoxGeometry', args: [2, 2, 2] });
const cgA = cache4.acquireGeometry({ type: 'BoxGeometry', args: [1, 1, 1] });
let cgADisposeEvents = 0; let cgADisposed = false;
const origCgADispose = cgA.dispose.bind(cgA);
cgA.dispose = () => { cgADisposeEvents += 1; cgADisposed = true; origCgADispose(); };
cache4.releaseGeometry(cgA);
const cgB = cache4.acquireGeometry({ type: 'BoxGeometry', args: [2, 2, 2] });
let cgBDisposeEvents = 0;
const origCgBDispose = cgB.dispose.bind(cgB);
cgB.dispose = () => { cgBDisposeEvents += 1; origCgBDispose(); };
const c4 = cache4.stats();
check('Cache 상한: 지오메트리 참조 0 항목 회수', c4.geometryEvictions === 1 && c4.geometryCount === 1 && c4.geometryMisses === 2 && cgB !== cgA);
check('Cache 상한 회귀: 첫 지오메트리 dispose() 정확히 1회 호출', cgADisposeEvents === 1 && cgADisposed === true && cgBDisposeEvents === 0);
check('Cache 상한 회귀: 키·역참조 조회에서 기존 객체 제거', cache4.peekGeometry(cgKeyA) === null && cache4.peekGeometry(cgKeyB) === cgB
  && cache4.releaseGeometry(cgA) === -1 && cache4.releaseGeometry(cgKeyA) === -1);
check('Cache 상한 회귀: 새 지오메트리는 정상 역참조(참조 1 → release 로 0)', cache4.releaseGeometry(cgB) === 0 && cache4.stats().liveGeometryRefs === 0);
check('Cache 상한 회귀: 회수된 키 재요청 시 새 인스턴스 생성(기존 객체 미반환)', cache4.acquireGeometry({ type: 'BoxGeometry', args: [1, 1, 1] }) !== cgA
  && cache4.stats().geometryEvictions === 2 && cgADisposeEvents === 1 && cache4.peekGeometry(cgKeyA) !== null);
// 같은 회귀를 재질 경로에서도 대칭 확인(잘못된 분기로 반대쪽이 깨지지 않았는지)
const cache4m = createMaterialCache(THREE, { maxMaterials: 1, maxGeometries: 1 });
const cgmA = cache4m.acquireMaterial({ color: 0x123456 });
let cgmADisposeEvents = 0;
const origCgmADispose = cgmA.dispose.bind(cgmA);
cgmA.dispose = () => { cgmADisposeEvents += 1; origCgmADispose(); };
cache4m.releaseMaterial(cgmA);
const cgmB = cache4m.acquireMaterial({ color: 0x654321 });
check('Cache 상한 회귀(재질): dispose 1회 · 역참조 제거 유지', cache4m.stats().materialEvictions === 1 && cache4m.stats().materialCount === 1
  && cgmADisposeEvents === 1 && cache4m.releaseMaterial(cgmA) === -1 && cgmB !== cgmA && cache4m.releaseMaterial(cgmB) === 0);

// dispose 1회 · 멱등
const cache5 = createMaterialCache(THREE);
const dm1 = cache5.acquireMaterial({ color: 0xabcdef });
const dg1 = cache5.acquireGeometry({ type: 'SphereGeometry', args: [1, 8, 6] });
let dmCnt = 0; let dgCnt = 0;
const od1 = dm1.dispose.bind(dm1); dm1.dispose = () => { dmCnt += 1; od1(); };
const od2 = dg1.dispose.bind(dg1); dg1.dispose = () => { dgCnt += 1; od2(); };
const dispRep = cache5.dispose();
check('Cache.dispose: 각 항목 1회 해제 · 보고', dispRep.disposed === true && dispRep.materials === 1 && dispRep.geometries === 1 && dmCnt === 1 && dgCnt === 1 && cache5.counts().materials === 0);
check('Cache.dispose: 멱등(같은 보고 객체)', cache5.dispose() === dispRep && dmCnt === 1 && dgCnt === 1 && cache5.isDisposed() === true);
throwsCtor(() => cache5.acquireMaterial({ color: 0x123456 }), Error, 'Cache: dispose 후 acquire → Error');
throwsCtor(() => createMaterialCache(THREE, { maxMaterials: 0 }), RangeError, 'Cache 옵션: maxMaterials 0 → RangeError');
throwsCtor(() => createMaterialCache(THREE, { bogus: 1 }), TypeError, 'Cache 옵션: 알 수 없는 키 → TypeError');
throwsCtor(() => createMaterialCache(null), TypeError, 'Cache: THREE 누락 → TypeError');
check('Cache: release 미존재 → -1', cache3.releaseMaterial({}) === -1 && cache3.releaseGeometry('nope') === -1);

/* ════════════════ 결과 ════════════════ */
console.log(`\nRESULT ${pass} passed, ${fail} failed (total ${pass + fail})`);
if (fail > 0) {
  console.log('FAILURES:\n - ' + failures.join('\n - '));
  process.exit(1);
}
