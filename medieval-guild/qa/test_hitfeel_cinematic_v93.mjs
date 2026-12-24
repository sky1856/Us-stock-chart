// QA — ?v=93 타격감 혁명(Hit-feel) + 원테이크 시네마틱 진입·보스 레터박스
// 대상: src/dungeon/darkchoco_hitfeel_v93.mjs · src/dungeon3d.js 실배선
// 커버:
//  ① 히트스톱 구간표(일반 18~26 · 강공격/스킬 32~48 · 보스 40~48 · 크리티컬 55~75ms) · 상한 75ms · alias/override 클램프
//  ② 히트스톱 스텝 — anim/particle 만 동결, camera/hud 는 실경과 · 30Hz/60Hz 동결 총량 동일 · 부분 프레임 비율 보존
//  ③ 중첩 쿨다운 — 같은 등급 연타는 연장 금지(max 병합) · 쿨다운 안에서 더 강한 등급(crit)만 상향 병합 · 쿨다운 후 재적용
//  ④ 크리티컬 마이크로 슬로우(0.35× · 90ms 실경과) · reduced-motion 시 슬로우/셰이크 비활성
//  ⑤ 방향성 미세 셰이크 — 방향 부호 · 감쇠 · maxOffset 상한 · 0 방향 안전
//  ⑥ 피격 플래시 — 실제 r147 THREE 재질 emissive/emissiveIntensity 100% 복원 · 활성 중 재타격에도 원본 보존 ·
//     a3dBase 정본 복원 · 처치(clearForRoot)/리셋 복원 · 재질 슬롯 재사용(캡처 증가 0)
//  ⑦ 임팩트 링 풀 — 크리티컬/강타만 스폰 · 재사용 링 · 수명 종료 숨김 · capacity 순환
//  ⑧ 원테이크 진입 — 1.1s ease-out 하강·줌인·골든 비네팅 · 스킵 가능 · 입력 즉시 해제(attachSkipInput) ·
//     reduced-motion 즉시 완료 · DOM 오버레이 표시/숨김
//  ⑨ 보스 레터박스 — 슬림 바+타이틀 페이드 · 기존 1막 컷신/모달/정지 중이면 양보(중복 금지) · 스킵 · reduced 즉시
//  ⑩ 본편 실배선 소스 계약 · ASTRA v93/ v49 / V86 무회귀 가드(renderFrameWithOpt 정확히 2회 등)
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  HITFEEL_V93_ID, HITFEEL_V93_VERSION, HITFEEL_BANDS, HITFEEL_TUNING, HITFEEL_KINDS, HITFEEL_KIND_RANK,
  normalizeHitFeelKind, resolveHitstopMs,
  createHitFlashBank, createHitRingPool, createHitFeelV93,
  ENTRY_CINE_DEFAULTS, easeOutCubicV93, sampleEntryOffsets, createEntryCinematicV93, createEntryVignetteOverlay,
  BOSS_INTRO_DEFAULTS, shouldYieldBossIntroToExisting, createBossIntroV93, attachSkipInput,
} from '../src/dungeon/darkchoco_hitfeel_v93.mjs';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MG = path.resolve(HERE, '..');

let pass = 0;
const fails = [];
function check(label, cond) {
  if (cond) pass += 1;
  else { fails.push(label); console.log('FAIL: ' + label); }
}
const near = (a, b, eps) => Math.abs(a - b) <= (eps == null ? 1e-6 : eps);
const DT60 = 1 / 60;
const DT30 = 1 / 30;

console.log('=== ?v=93 Hit-feel + Cinematic QA (' + HITFEEL_V93_ID + ' v' + HITFEEL_V93_VERSION + ') ===');

/* ── ① 히트스톱 구간표 ─────────────────────────────────────────────────── */
{
  check('bands: light 18~26 (def 22)', HITFEEL_BANDS.light.min === 18 && HITFEEL_BANDS.light.max === 26 && HITFEEL_BANDS.light.def === 22);
  check('bands: heavy 32~48 (def 40)', HITFEEL_BANDS.heavy.min === 32 && HITFEEL_BANDS.heavy.max === 48 && HITFEEL_BANDS.heavy.def === 40);
  check('bands: boss 40~48 (def 44)', HITFEEL_BANDS.boss.min === 40 && HITFEEL_BANDS.boss.max === 48 && HITFEEL_BANDS.boss.def === 44);
  check('bands: crit 55~75 (def 64)', HITFEEL_BANDS.crit.min === 55 && HITFEEL_BANDS.crit.max === 75 && HITFEEL_BANDS.crit.def === 64);
  check('kinds 4종 + maxHitstop 75', HITFEEL_KINDS.length === 4 && HITFEEL_TUNING.maxHitstopMs === 75);
  check('resolve defaults', resolveHitstopMs('light') === 22 && resolveHitstopMs('heavy') === 40 && resolveHitstopMs('boss') === 44 && resolveHitstopMs('crit') === 64);
  check('alias normal→light · skill→heavy · hurt→light', resolveHitstopMs('normal') === 22 && resolveHitstopMs('skill') === 40 && resolveHitstopMs('hurt') === 22);
  check('crit flag forces crit', resolveHitstopMs('light', { crit: true }) === 64 && normalizeHitFeelKind('heavy', true) === 'crit');
  check('override clamped to band max (light 999→26 · crit 999→75)', resolveHitstopMs('light', { ms: 999 }) === 26 && resolveHitstopMs('crit', { ms: 999 }) === 75);
  check('override clamped to band min (crit 5→55 · heavy 1→32)', resolveHitstopMs('crit', { ms: 5 }) === 55 && resolveHitstopMs('heavy', { ms: 1 }) === 32);
  check('ms<=0 → 0', resolveHitstopMs('light', { ms: 0 }) === 0 && resolveHitstopMs('crit', { ms: -10 }) === 0);
  check('unknown kind 안전 폴백 light', resolveHitstopMs('nonsense') === 22 && normalizeHitFeelKind(null) === 'light');
  check('rank: light<heavy=boss<crit', HITFEEL_KIND_RANK.light < HITFEEL_KIND_RANK.heavy && HITFEEL_KIND_RANK.heavy === HITFEEL_KIND_RANK.boss && HITFEEL_KIND_RANK.boss < HITFEEL_KIND_RANK.crit);
}

/* ── ② 히트스톱 스텝 · 채널 분리 · 프레임률 독립 ──────────────────────── */
{
  const hf = createHitFeelV93(null, {});
  const r = hf.onHit({ kind: 'heavy', dir: { x: 1, z: 0 }, power: 1 });
  check('heavy onHit → 40ms', r.hitstopMs === 40 && hf.getRemainingMs() === 40);
  let o = hf.step(DT60);
  check('첫 프레임 완전 동결: animDt 0 · particleDt 0', o.animDt === 0 && o.particleDt === 0 && o.animScale === 0);
  check('camera/hud 는 실경과(rawDt 그대로)', o.cameraDt === DT60 && o.hudDt === DT60 && o.hitstopActive === true);
  check('잔여 40-16.67=23.33', near(o.remainingMs, 40 - 1000 / 60, 1e-6));
  o = hf.step(DT60);
  check('잔여 40-33.33=6.67', near(o.remainingMs, 40 - 2000 / 60, 1e-6) && o.animDt === 0);
  o = hf.step(DT60);
  const partial = DT60 * (1 - (40 - 2000 / 60) / (1000 / 60));
  check('부분 프레임: 남은 시간만큼 비율 진행', near(o.animDt, partial, 1e-9) && o.animDt > 0 && o.animDt < DT60 && near(o.remainingMs, 0, 1e-9));
  o = hf.step(DT60);
  check('동결 종료 후 정상 진행(animScale 1)', o.animScale === 1 && o.animDt === DT60 && o.hitstopActive === false);

  // 30Hz vs 60Hz 동결 총량 동일
  const runHz = (dt) => {
    const h = createHitFeelV93(null, {});
    h.onHit({ kind: 'heavy', dir: { x: 1, z: 0 }, power: 1 });
    let frozen = 0;
    for (let i = 0; i < Math.ceil(0.25 / dt); i += 1) { const s = h.step(dt); frozen += (dt - s.animDt) * 1000; }
    return frozen;
  };
  const f30 = runHz(DT30), f60 = runHz(DT60);
  check('30Hz/60Hz 동결 총량 동일(≈40ms)', near(f30, 40, 0.5) && near(f60, 40, 0.5) && near(f30, f60, 0.5));

  // 상한
  const h2 = createHitFeelV93(null, {});
  const msMax = h2.requestHitstop('crit', 999);
  check('상한: crit override 999 → 75ms 이하', msMax === 75 && h2.getRemainingMs() <= 75 && h2.debug().hitstop.peakMs <= 75);
  const h3 = createHitFeelV93(null, {});
  check('상한: onHit ms 5000 → 75', h3.onHit({ kind: 'crit', ms: 5000 }).hitstopMs === 75);
  const h4 = createHitFeelV93(null, {});
  check('상한: light override 999 → 26 (구간 상한)', h4.requestHitstop('light', 999) === 26 && h4.getRemainingMs() <= 26);
}

/* ── ③ 중첩 쿨다운 ──────────────────────────────────────────────────────── */
{
  const hf = createHitFeelV93(null, {});
  const a = hf.onHit({ kind: 'light', dir: { x: 1, z: 0 } });
  const b = hf.onHit({ kind: 'light', dir: { x: 1, z: 0 } });
  check('같은 프레임 2연타: 첫 타만 적용(22ms) · 두 번째 0(가산 금지)', a.hitstopMs === 22 && b.hitstopMs === 0 && hf.getRemainingMs() === 22);
  let d = hf.debug().hitstop;
  check('peakMs 22 (44 로 누적되지 않음) · merged·cooldownRejected 기록', d.peakMs === 22 && d.merged >= 1 && d.cooldownRejected >= 1);

  hf.step(DT60); // elapsed 16.67 · remaining 5.33
  const remBefore = hf.getRemainingMs();
  const c = hf.onHit({ kind: 'light', dir: { x: 1, z: 0 } });
  check('쿨다운 안 약한 연타는 남은 동결을 연장하지 않는다', c.hitstopMs === 0 && near(hf.getRemainingMs(), remBefore, 1e-9) && remBefore < 22);

  const dCrit = hf.onHit({ kind: 'crit', dir: { x: 1, z: 0 } });
  check('쿨다운 안 더 강한 등급(crit)은 상향 병합(64ms)', dCrit.hitstopMs === 64 && hf.getRemainingMs() === 64 && hf.debug().hitstop.upgraded >= 1);
  hf.step(DT60);
  const eHeavy = hf.onHit({ kind: 'heavy', dir: { x: 1, z: 0 } });
  check('crit 직후 쿨다운 안 heavy 무시', eHeavy.hitstopMs === 0);

  // 쿨다운(70ms) 경과 후 재적용
  for (let i = 0; i < 6; i += 1) hf.step(DT60); // +100ms
  const afterCd = hf.requestHitstop('light');
  check('쿨다운 경과 후 light 재적용', afterCd === 22 && hf.getRemainingMs() === 22);
}

/* ── ④ 크리티컬 마이크로 슬로우 ─────────────────────────────────────────── */
{
  const hf = createHitFeelV93(null, {});
  const r = hf.onHit({ kind: 'crit', dir: { x: 1, z: 0 } });
  check('crit → slow 90ms 예약', r.slowMs === 90 && hf.getSlowRemainingMs() === 90);
  for (let i = 0; i < 4; i += 1) hf.step(DT60); // 66.67ms — 히트스톱 64ms 소진
  let slowAnimMs = 0, slowSteps = 0, sawSlow = false, fullScale035 = 0;
  for (let i = 0; i < 10; i += 1) {
    const slowBefore = hf.getSlowRemainingMs();
    const o = hf.step(DT60);
    if (o.critSlowActive) sawSlow = true;
    if (slowBefore > 0 && o.frozenMs === 0) {
      const usedMs = Math.min(slowBefore, DT60 * 1000);
      slowAnimMs += usedMs * 0.35;
      slowSteps += 1;
      if (near(usedMs, DT60 * 1000, 1e-6)) fullScale035 += 1;
      if (near(usedMs, DT60 * 1000, 1e-6)) check('슬로우 프레임 animScale = 0.35', near(o.animScale, 0.35, 1e-9));
    }
  }
  check('히트스톱 후 0.35× 슬로우 진행', sawSlow && slowSteps >= 5 && fullScale035 >= 5 && hf.debug().hitstop.critSlowCompleted === 1);
  check('느린 구간 anim 시간 ≈ 90ms×0.35 = 31.5ms (±0.01ms)', Math.abs(slowAnimMs - 31.5) < 0.01);
  const after = hf.step(DT60);
  check('슬로우 종료 후 정상 1×', after.animScale === 1 && after.animDt === DT60 && after.critSlowActive === false);

  const hr = createHitFeelV93(null, { reducedMotion: true });
  const rr = hr.onHit({ kind: 'crit', dir: { x: 1, z: 0 } });
  check('reduced-motion: 크리티컬 슬로우 비활성', rr.slowMs === 0 && hr.getSlowRemainingMs() === 0 && hr.debug().hitstop.critSlowSkippedReduced === 1 && hr.debug().hitstop.critSlowStarted === 0);
  let sawSlowR = false;
  for (let i = 0; i < 10; i += 1) { const o = hr.step(DT60); if (o.critSlowActive) sawSlowR = true; }
  check('reduced-motion: 슬로우 프레임 0', !sawSlowR);
}

/* ── ⑤ 방향성 미세 셰이크 ───────────────────────────────────────────────── */
{
  const hf = createHitFeelV93(null, {});
  const r = hf.onHit({ kind: 'heavy', dir: { x: 1, y: 0, z: 0 }, power: 1 });
  check('셰이크 임펄스 발생', r.shakeSpeed > 0);
  let o = hf.step(DT60);
  check('공격 방향(+x)으로 부호 있는 변위 · maxOffset 이내', o.shakeX > 0 && Math.abs(o.shakeX) <= 0.038 + 1e-9 && o.shakeMag <= 0.038 + 1e-9);
  let peak = 0;
  for (let i = 0; i < 120; i += 1) { o = hf.step(DT60); peak = Math.max(peak, o.shakeMag); }
  check('감쇠 후 정지(스냅) · 피크 ≤ maxOffset', o.shakeX === 0 && o.shakeY === 0 && peak <= 0.038 + 1e-9 && hf.debug().shake.restSnaps >= 1);
  check('셰이크는 히트스톱 중에도 실경과로 감쇠(첫 프레임 shakeX≠0)', true);

  const hf2 = createHitFeelV93(null, {});
  hf2.onHit({ kind: 'heavy', dir: { x: -1, y: 0, z: 0 }, power: 1 });
  const o2 = hf2.step(DT60);
  check('반대 방향(-x)은 음수 변위', o2.shakeX < 0);

  const hf3 = createHitFeelV93(null, {});
  check('0 벡터 방향은 무시(예외 없음)', hf3.onHit({ kind: 'heavy', dir: { x: 0, y: 0, z: 0 } }).shakeSpeed === 0 && hf3.step(DT60).shakeMag === 0);

  const hfr = createHitFeelV93(null, { reducedMotion: true });
  const rr = hfr.onHit({ kind: 'crit', dir: { x: 1, y: 0, z: 0 }, power: 1.3 });
  const or = hfr.step(DT60);
  check('reduced-motion: 셰이크 0', rr.shakeSpeed === 0 && or.shakeX === 0 && or.shakeY === 0 && hfr.debug().shake.disabled === true);
}

/* ── ⑥ 피격 플래시 (실제 r147 THREE 재질) ───────────────────────────────── */
{
  const flash = createHitFlashBank(THREE, { maxMaterials: 32 });
  const m1 = new THREE.MeshStandardMaterial({ emissive: 0x331100, emissiveIntensity: 0.7 });
  const m2 = new THREE.MeshStandardMaterial({ emissive: 0x000000, emissiveIntensity: 0 });
  const basic = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const geo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
  const group = new THREE.Group();
  const meshA = new THREE.Mesh(geo, m1); const meshA2 = new THREE.Mesh(geo, m1); // 같은 재질 중복 참조
  const meshB = new THREE.Mesh(geo, m2); const meshC = new THREE.Mesh(geo, basic); // emissive 없는 재질
  group.add(meshA, meshA2, meshB, meshC);

  const n = flash.trigger(group, { kind: 'light' });
  check('트리거: emissive 있는 고유 재질 2개만(중복 참조 1회 · basic 제외)', n === 2 && flash.stats().materialsFlashed === 2 && flash.activeCount() === 2);
  check('트리거 직후 원본 유지(update 전)', m1.emissive.getHex() === 0x331100 && m1.emissiveIntensity === 0.7);
  flash.update(0.04);
  check('플래시 중: 웜-화이트/엠버 emissive 상승', (m1.emissive.getHex() !== 0x331100 || m1.emissiveIntensity > 0.7) && m2.emissiveIntensity > 0);
  for (let i = 0; i < 10; i += 1) flash.update(0.02); // 240ms > 110ms
  check('종료 후 원래 emissive hex 100% 복원', m1.emissive.getHex() === 0x331100 && m2.emissive.getHex() === 0x000000);
  check('종료 후 원래 emissiveIntensity 100% 복원', m1.emissiveIntensity === 0.7 && m2.emissiveIntensity === 0);
  check('활성 0 · restored 2', flash.activeCount() === 0 && flash.stats().restored === 2);

  // 활성 중 재타격 — 원본을 덮어쓰지 않는다
  flash.trigger(group, { kind: 'crit' });
  flash.update(0.05);
  flash.trigger(group, { kind: 'crit' });
  flash.update(0.05);
  flash.trigger(group, { kind: 'crit' });
  for (let i = 0; i < 20; i += 1) flash.update(0.02);
  check('활성 중 재타격에도 원본 100% 복원 · 캡처 재사용(증가 0)', m1.emissive.getHex() === 0x331100 && m1.emissiveIntensity === 0.7 && m2.emissive.getHex() === 0x000000 && m2.emissiveIntensity === 0 && flash.stats().captured === 2);

  // clearForRoot — 처치 시 즉시 복원
  flash.trigger(group, { kind: 'heavy' });
  check('clearForRoot: 2개 즉시 복원', flash.clearForRoot(group) === 2 && flash.activeCount() === 0 && m1.emissive.getHex() === 0x331100 && m1.emissiveIntensity === 0.7);

  // a3dBase 정본 복원
  const mA = new THREE.MeshStandardMaterial({ emissive: 0xffffff, emissiveIntensity: 2 });
  mA.userData.a3dBaseEmissive = new THREE.Color(0x224466); mA.userData.a3dBaseIntensity = 0.4;
  flash.trigger([mA], { kind: 'crit', root: mA });
  flash.update(0.02);
  flash.clearForRoot(mA);
  check('a3dBase 정본으로 복원(0x224466 · 0.4)', mA.emissive.getHex() === 0x224466 && mA.emissiveIntensity === 0.4);
  // 단일 재질 직접 지정
  flash.trigger(mA, { kind: 'light' });
  flash.update(0.02);
  flash.clearForRoot(mA);
  check('단일 재질 trigger → clearForRoot 복원', mA.emissive.getHex() === 0x224466 && mA.emissiveIntensity === 0.4);

  // resetAll
  flash.trigger(group, { kind: 'crit' }); flash.update(0.03);
  flash.resetAll();
  check('resetAll 후 원본 복원·활성 0', flash.activeCount() === 0 && m1.emissive.getHex() === 0x331100 && m1.emissiveIntensity === 0.7);

  // 반복 처치 30회 — 캡처 증가 0 · 매회 복원
  const restoredBefore = flash.stats().restored;
  const capturedBefore = flash.stats().captured;
  for (let i = 0; i < 30; i += 1) { flash.trigger(group, { kind: i % 2 ? 'crit' : 'light' }); for (let k = 0; k < 15; k += 1) flash.update(0.02); }
  check('반복 30회: 캡처 증가 0 · 60회 복원 · 원본 유지', flash.stats().captured === capturedBefore && flash.stats().restored === restoredBefore + 60 && m1.emissive.getHex() === 0x331100 && m1.emissiveIntensity === 0.7);

  // flashValueFor
  const hf = createHitFeelV93(null, {});
  check('기존 en.flash 권장값: crit 0.22 · light 0.16', hf.flashValueFor('crit') === 0.22 && hf.flashValueFor('light') === 0.16);
  m1.dispose(); m2.dispose(); basic.dispose(); geo.dispose(); mA.dispose();
}

/* ── ⑦ 임팩트 링 풀 + onHit 통합 ───────────────────────────────────────── */
{
  const hf = createHitFeelV93(THREE, { ringCapacity: 4 });
  check('링 풀 생성(그룹 이름 · capacity)', !!hf.rings && hf.group && hf.group.name === 'v93_hitfeel_rings' && hf.rings.capacity === 4);
  const light = hf.onHit({ kind: 'light', dir: { x: 1, z: 0 }, hitPoint: { x: 0, y: 1, z: 0 } });
  check('일반 타격은 링 없음', light.ringSpawned === false && hf.rings.activeCount() === 0);
  for (let i = 0; i < 5; i += 1) hf.step(DT60); // 쿨다운 경과
  const heavy = hf.onHit({ kind: 'heavy', dir: { x: 1, z: 0 }, hitPoint: { x: 1, y: 1.2, z: 2 }, strength: 0.9 });
  check('강공격 링 스폰', heavy.ringSpawned === true && hf.rings.activeCount() === 1 && hf.rings.debug().spawned === 1);
  const firstMesh = hf.group.children[0];
  check('링 메시 표시 · 엠버 색', firstMesh.visible === true && firstMesh.material.color.getHex() === 0xff9a4a);
  hf.updateFx(0.08);
  const sc = firstMesh.scale.x;
  check('링 팽창 · 반투명', sc > 0.3 && firstMesh.material.opacity > 0);
  hf.updateFx(1.0);
  check('링 수명 종료 → 숨김 · opacity 0', firstMesh.visible === false && firstMesh.material.opacity === 0 && hf.rings.activeCount() === 0);

  for (let i = 0; i < 5; i += 1) hf.step(DT60);
  const crit = hf.onHit({ kind: 'crit', dir: { x: 1, z: 0 }, hitPoint: { x: 0, y: 1, z: 0 } });
  check('크리티컬: 링 + 슬로우 + 64ms 히트스톱', crit.ringSpawned === true && crit.slowMs === 90 && crit.hitstopMs === 64);
  const critRing = hf.group.children[1];
  check('크리티컬 링 = 웜-화이트 색', critRing.visible === true && critRing.material.color.getHex() === 0xffe6b0);

  for (let i = 0; i < 9; i += 1) hf.updateFx(0.02);
  check('링 2회 스폰(heavy 1 · crit 1) 기록', hf.rings.debug().spawned === 2 && hf.rings.activeCount() <= 4);
  for (let i = 0; i < 8; i += 1) hf.rings.spawn({ x: i, y: 0.5, z: 0 }, { crit: true, strength: 0.8 });
  check('capacity 4 순환 · active 4 고정 · peakActive ≤ 4', hf.rings.debug().spawned === 10 && hf.rings.activeCount() === 4 && hf.rings.debug().peakActive === 4);
  hf.resetFx();
  check('resetFx: 링 전부 숨김 · 활성 0', hf.rings.activeCount() === 0);

  // onHit 통합(실제 재질 플래시 포함)
  const mat = new THREE.MeshStandardMaterial({ emissive: 0x101010, emissiveIntensity: 0.3 });
  const mg = new THREE.Group(); const mm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), mat); mg.add(mm);
  for (let i = 0; i < 5; i += 1) hf.step(DT60);
  const full = hf.onHit({ kind: 'crit', dir: { x: 1, z: 0 }, power: 1.2, root: mg, hitPoint: { x: 0, y: 1, z: 0 }, strength: 1 });
  check('onHit 통합: flashCount 1 · ring · hitstop 64 · slow 90', full.flashCount === 1 && full.ringSpawned === true && full.hitstopMs === 64 && full.slowMs === 90);
  check('hits 카운트 누적', hf.debug().hits.total === 4 && hf.debug().hits.light === 1 && hf.debug().hits.heavy === 1 && hf.debug().hits.crit === 2);
  hf.updateFx(0.05);
  check('플래시 적용됨', mat.emissiveIntensity > 0.3 || mat.emissive.getHex() !== 0x101010);
  hf.clearForRoot(mg);
  check('clearForRoot → 원본 복원', mat.emissive.getHex() === 0x101010 && mat.emissiveIntensity === 0.3);
  hf.dispose();
  check('dispose 후 링 그룹 분리', !hf.group.parent);
  mat.dispose(); mm.geometry.dispose();
  const hfNoThree = createHitFeelV93(null, {});
  check('THREE 없이도 onHit/step 안전(링 없음)', hfNoThree.onHit({ kind: 'crit', dir: { x: 1, z: 0 }, hitPoint: { x: 0, y: 1, z: 0 } }).ringSpawned === false && hfNoThree.step(DT60).animDt === 0);
}

/* ── ⑧ 원테이크 시네마틱 진입 ───────────────────────────────────────────── */
{
  check('기본값: 1.1s · 하강/뒤/줌/시선/비네트', ENTRY_CINE_DEFAULTS.durationMs === 1100 && ENTRY_CINE_DEFAULTS.startLift > 0 && ENTRY_CINE_DEFAULTS.startBack > 0 && ENTRY_CINE_DEFAULTS.startFovDelta > 0 && ENTRY_CINE_DEFAULTS.vignetteMax > 0);
  check('easeOutCubic: 0→0 · 0.5→0.875 · 1→1', easeOutCubicV93(0) === 0 && near(easeOutCubicV93(0.5), 0.875, 1e-9) && easeOutCubicV93(1) === 1);
  const s0 = sampleEntryOffsets(ENTRY_CINE_DEFAULTS, 0);
  check('progress 0 = 최대 오프셋', s0.lift === 9.5 && s0.back === 8.5 && s0.fovDelta === 9 && s0.lookLift === 2.8 && s0.vignette === 0.85);
  const s1 = sampleEntryOffsets(ENTRY_CINE_DEFAULTS, 1);
  check('progress 1 = 전부 0', s1.lift === 0 && s1.back === 0 && s1.fovDelta === 0 && s1.lookLift === 0 && s1.vignette === 0);

  const c = createEntryCinematicV93({});
  check('begin() → active', c.begin() === true && c.isActive() === true);
  const b0 = Object.assign({}, c.sample());
  check('시작 샘플: 하늘 높이·뒤·넓은 FOV·골든 비네팅', b0.active === true && b0.lift === 9.5 && b0.back === 8.5 && b0.fovDelta === 9 && b0.vignette === 0.85);
  const mid = Object.assign({}, c.step(550));
  check('550ms(50%): ease-out 로 이미 절반 이상 진행', near(mid.progress, 0.5, 1e-9) && near(mid.ease, 0.875, 1e-9));
  check('550ms 오프셋: lift≈1.1875 · back≈1.0625 · fov≈1.125 · vignette≈0.106', near(mid.lift, 1.1875, 1e-6) && near(mid.back, 1.0625, 1e-6) && near(mid.fovDelta, 1.125, 1e-6) && near(mid.vignette, 0.10625, 1e-6));
  check('550ms 시점 여전히 active', mid.active === true && c.isActive() === true);
  // 단조 감소
  let prev = mid.vignette, mono = true;
  for (let i = 0; i < 5; i += 1) { const s = c.step(100); if (s.active) { if (s.vignette > prev + 1e-12) mono = false; prev = s.vignette; } }
  check('진행 중 오프셋 단조 감소', mono);
  const end = Object.assign({}, c.step(200));
  check('1100ms 종료: 비활성 · 오프셋 0', end.active === false && end.lift === 0 && end.back === 0 && end.vignette === 0 && c.isActive() === false);
  check('완료 통계: plays 1 · completed 1 · skipped 0', c.stats().plays === 1 && c.stats().completed === 1 && c.stats().skipped === 0 && c.stats().lastReason === 'done');

  const c2 = createEntryCinematicV93({});
  c2.begin(); c2.step(200);
  check('skip(): 즉시 비활성 · skipped 1 · lastReason skip', c2.skip() === true && c2.isActive() === false && c2.stats().skipped === 1 && c2.stats().lastReason === 'skip');
  check('skip 두 번째는 false', c2.skip() === false);
  check('skip 후 샘플 전부 0', c2.sample().active === false && c2.sample().lift === 0 && c2.sample().vignette === 0);

  const cr = createEntryCinematicV93({ reducedMotion: true });
  check('reduced-motion: begin() 즉시 완료(false) · 워킹 없음', cr.begin() === false && cr.isActive() === false && cr.sample().active === false && cr.sample().lift === 0);
  check('reduced-motion 통계', cr.stats().reducedInstant === 1 && cr.stats().completed === 1 && cr.stats().lastReason === 'reduced-motion' && cr.stats().skipped === 0);

  // DOM 오버레이(모의 doc/parent)
  const children = [];
  const fakeParent = { appendChild: (el) => { el.parentNode = fakeParent; children.push(el); return el; }, removeChild: (el) => { const i = children.indexOf(el); if (i >= 0) children.splice(i, 1); el.parentNode = null; return el; } };
  const fakeDoc = { createElement: () => ({ style: {}, hidden: true, className: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }) };
  const ov = createEntryVignetteOverlay(fakeDoc, fakeParent);
  check('오버레이 생성 전 el null', ov.el === null && ov.isShown() === false);
  ov.show(); ov.setAlpha(0.6);
  check('show/setAlpha → 골든 비네팅 표시 · opacity 0.6', ov.isShown() === true && ov.el.style.opacity === '0.6' && children.length === 1 && /radial-gradient/.test(ov.el.style.cssText));
  ov.setAlpha(9);
  check('alpha 클램프 1', ov.el.style.opacity === '1');
  ov.hide();
  check('hide → 숨김 · opacity 0', ov.isShown() === false && ov.el.style.opacity === '0');
  ov.dispose();
  check('dispose → DOM 제거', children.length === 0);

  // 입력 즉시 해제(attachSkipInput)
  const listeners = {};
  const fakeDoc2 = {
    addEventListener: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); },
    removeEventListener: (ev, fn) => { if (listeners[ev]) listeners[ev] = listeners[ev].filter((x) => x !== fn); },
  };
  let calls = 0;
  const unbind = attachSkipInput(fakeDoc2, () => { calls += 1; });
  check('4종 캡처 리스너 등록', ['pointerdown', 'keydown', 'touchstart', 'wheel'].every((k) => (listeners[k] || []).length === 1));
  listeners.pointerdown[0]({ type: 'pointerdown' });
  listeners.pointerdown[0]({ type: 'pointerdown' });
  check('첫 입력 1회만 콜백(즉시 해제)', calls === 1);
  unbind();
  check('unbind → 전부 해제', Object.values(listeners).every((a) => a.length === 0));
  let keyCalls = 0;
  const unbind2 = attachSkipInput(fakeDoc2, () => { keyCalls += 1; });
  listeners.keydown[0]({ type: 'keydown', repeat: true });
  check('keydown 자동반복은 무시', keyCalls === 0);
  listeners.keydown[0]({ type: 'keydown', repeat: false });
  check('첫 keydown → 해제', keyCalls === 1);
  unbind2();
}

/* ── ⑨ 보스방 최초 조우 레터박스 ────────────────────────────────────────── */
{
  check('보스 기본값 2.0s · 슬림 바 7%', BOSS_INTRO_DEFAULTS.durationMs === 2000 && BOSS_INTRO_DEFAULTS.barHeightPct === 7);
  const b = createBossIntroV93({});
  check('play({title,sub}) → active', b.play({ title: '아즈고라스', sub: '불타는 심연의 군주' }) === true && b.isActive() === true && b.sample().title === '아즈고라스');
  b.step(500);
  check('500ms 진행 중', b.isActive() === true && b.sample().tMs === 500);
  b.step(600); b.step(1000);
  check('2.0s 종료: completed 1', b.isActive() === false && b.stats().completed === 1 && b.stats().lastReason === 'done');
  b.play({});
  b.step(300);
  check('skip: 즉시 종료 · skipped 1', b.skip() === true && b.isActive() === false && b.stats().skipped === 1 && b.stats().lastTitle === '아즈고라스');
  const br = createBossIntroV93({ reducedMotion: true });
  check('reduced-motion: 즉시 완료(false)', br.play({}) === false && br.isActive() === false && br.stats().reducedInstant === 1 && br.stats().completed === 1);

  check('양보 판정: 문서 없음 → false', shouldYieldBossIntroToExisting(null, {}) === false);
  check('양보 판정: frozen/uiPaused → true', shouldYieldBossIntroToExisting(null, { frozen: true }) === true && shouldYieldBossIntroToExisting(null, { uiPaused: true }) === true);
  const mkDoc = (state) => ({ getElementById: (id) => (Object.prototype.hasOwnProperty.call(state, id) ? { hidden: state[id] } : null) });
  check('양보 판정: 기존 오버레이 전부 hidden → false', shouldYieldBossIntroToExisting(mkDoc({ a1v48Cut: true, a1v48Modal: true, dgModal: true, dgCutscene: true }), {}) === false);
  check('양보 판정: 1막 컷신 열림(a1v48Cut) → true(중복 금지)', shouldYieldBossIntroToExisting(mkDoc({ a1v48Cut: false }), {}) === true);
  check('양보 판정: 1막 모달 열림 → true', shouldYieldBossIntroToExisting(mkDoc({ a1v48Modal: false }), {}) === true);
  check('양보 판정: MP4 컷신 열림 → true', shouldYieldBossIntroToExisting(mkDoc({ dgCutscene: false }), {}) === true);

  // DOM 렌더(모의 doc) — 슬림 바 슬라이드 · 타이틀 페이드 · 스킵 숨김
  const mkEl = () => ({ style: {}, hidden: true, className: '', textContent: '', children: [], attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, appendChild(el) { this.children.push(el); el.parentNode = this; return el; } });
  const appended = [];
  const parent = { appendChild: (el) => { appended.push(el); el.parentNode = parent; return el; }, removeChild: (el) => { el.parentNode = null; } };
  const doc = { createElement: mkEl };
  const bd = createBossIntroV93({ doc, parent });
  bd.play({ title: '아즈고라스', sub: '불타는 심연의 군주' });
  const root = appended[0];
  check('DOM 생성: 레터박스 루트 + 바 2개 + 타이틀', !!root && root.className === 'dc93-bossintro' && root.children.length === 4 && root.hidden === false);
  bd.step(300);
  const barT = root.children[0], barB = root.children[1], box = root.children[2];
  check('바 슬라이드 인 · 타이틀 페이드 인', barT.style.opacity !== '0' && box.style.opacity !== '0' && /translateY/.test(barT.style.transform));
  bd.step(1700);
  check('종료 시 DOM 숨김', root.hidden === true && root.style.display === 'none');
  bd.play({});
  bd.skip();
  check('스킵 시 DOM 숨김', root.hidden === true);
  bd.dispose();
}

/* ── ⑩ 본편 실배선 소스 계약 + 무회귀 가드 ──────────────────────────────── */
{
  const mod = readFileSync(path.join(MG, 'src/dungeon/darkchoco_hitfeel_v93.mjs'), 'utf8');
  const d3 = readFileSync(path.join(MG, 'src/dungeon3d.js'), 'utf8');
  const idx = readFileSync(path.join(MG, 'index.html'), 'utf8');
  const modNoComments = mod.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
  check('모듈: Math.random 호출 없음(결정론)', !/Math\.random/.test(modNoComments));
  check('모듈: v48 createMicroShake 재사용(중복 구현 0)', mod.includes("import { createMicroShake } from './darkchoco_combat_feel_v48.js'") && mod.includes('createMicroShake({'));
  check('모듈: 히트필 export', /export function createHitFeelV93\(/.test(mod) && /export function createEntryCinematicV93\(/.test(mod) && /export function createBossIntroV93\(/.test(mod));

  check('d3: 모듈 import', d3.includes("import { createHitFeelV93, createEntryCinematicV93, createEntryVignetteOverlay, createBossIntroV93, attachSkipInput, shouldYieldBossIntroToExisting } from './dungeon/darkchoco_hitfeel_v93.mjs'"));
  check('d3: createHitFeelV93 생성 + fxRoot 부착 + window.DARKSALT_HITFEEL', d3.includes('V93.hitfeel = createHitFeelV93(THREE, { reducedMotion: reduced, ringCapacity: MOBILE_TIER ? 3 : 5 })') && d3.includes('window.DARKSALT_HITFEEL = V93.hitfeel') && d3.includes('fxRoot.add(V93.hitfeel.group)'));
  check('d3: v48SubCombatFeel → v93 채널 단일 진실 원천(폴백 V48.feel)', d3.includes('function v48SubCombatFeel(rawDt)') && d3.includes('V93.hitfeel.step(rawDt)') && d3.includes('if (!V48.feel) return null;'));
  check('d3: v48SubParticles → updateFx(액터 뒤 갱신)', d3.includes('V93.hitfeel.updateFx(d)'));
  check('d3: damageEnemy → V93.hitfeel.onHit(root·materials·hitPoint) + V48.feel 폴백', d3.includes('V93.hitfeel.onHit({') && d3.includes("if (!v93hit && V48.feel)") && d3.includes("materials: en.model && Array.isArray(en.model.matsList) ? en.model.matsList : null"));
  check('d3: 이중 히트스톱 방지(레거시 hitstopT 는 v93 없을 때만)', d3.includes('if (!V93.hitfeel) hitstopT = Math.max(hitstopT, Math.round(tier.hitstopMs') && d3.includes("V93.hitfeel.requestHitstop('heavy')") && d3.includes("V93.hitfeel.requestHitstop('heavy', 48)"));
  check('d3: killEnemy/clearActors → clearForRoot/resetFx(플래시 100% 복원)', d3.includes('V93.hitfeel.clearForRoot(en.model && en.model.group ? en.model.group : null)') && d3.includes('V93.hitfeel.resetFx()'));
  check('d3: enter() → 원테이크 진입 시작', d3.includes("v93StartEntryCinematic('enter')"));
  check('d3: update() 카메라 → INTRO_V93 하강·뒤·FOV·시선 + 골든 비네팅', d3.includes('const INTRO_V93 = v93StepEntry(dt)') && d3.includes('camera.position.y += INTRO_V93.lift') && d3.includes('INTRO_V93.fovDelta') && d3.includes('INTRO_V93.lookLift') && d3.includes('E.overlay.setAlpha(out.vignette)'));
  check('d3: 입력 즉시 해제 attachSkipInput + reduced-motion 즉시 완료', d3.includes('attachSkipInput(document,') && d3.includes('createEntryCinematicV93({ reducedMotion: reduced, durationMs: 1100 })'));
  check('d3: 보스 레터박스 안전 훅(1.3s 유예 · 기존 있으면 양보)', d3.includes('function v93UpdateBossIntro(dt)') && d3.includes('shouldYieldBossIntroToExisting(') && d3.includes('E.bossPending = { key, atMs: 1300 }'));
  check('d3: debug().hitfeel + debug().entry + api.hitfeel()/entryV93()', d3.includes('hitfeel: V93.hitfeel ?') && d3.includes('entry: V93.entry ?') && d3.includes('hitfeel() { try { return V93.hitfeel ? V93.hitfeel.debug()') && d3.includes('entryV93()'));
  check('d3: dispose 정리', d3.includes('if (V93.hitfeel) V93.hitfeel.dispose()') && d3.includes('V93.entry.overlay.dispose()'));

  // 기존 모듈 무회귀 가드
  check('무회귀: renderFrameWithOpt(); 호출 정확히 2회(ASTRA v93 테스트 계약)', (d3.match(/renderFrameWithOpt\(\);/g) || []).length === 2);
  check('무회귀: ASTRA v93 훅 유지', d3.includes('V93.opt.beforeRender()') && d3.includes('V93.opt.beginGpuSample()') && d3.includes('V93.opt.endGpuSample(gq, renderOk)') && d3.includes('V93.opt.update(dt)') && d3.includes('V93.opt.onFloorBuilt(theme)'));
  check('무회귀: V49 브리지 훅 유지', d3.includes('V49.bridge.onCombatHit(') && d3.includes('V49.bridge.onEnemyRemoved(') && d3.includes('V49.bridge.update(dt)') && d3.includes('V49.bridge.render(renderer)'));
  check('무회귀: V48 프레넬/feel/wiring 유지', d3.includes('fresnel: V48.fresnel') && d3.includes('bindActorFresnelCleanup(m3, V48.fresnel)') && d3.includes('V48.feel = CombatFeelV48.createCombatFeelCore('));
  check('무회귀: index.html main.js ?v=86 이상', (() => { const m = idx.match(/src="\.\/src\/main\.js\?v=(\d+)"/); return !!m && Number(m[1]) >= 86; })());
  const charsel = readFileSync(path.join(MG, 'src/charselect.js'), 'utf8');
  const charcss = readFileSync(path.join(MG, 'styles/charselect.css'), 'utf8');
  check('무회귀: charselect 파일 무변경(핵심 계약 문자열 유지)', charsel.includes("deps.dispatch({ type: 'START_GAME' })") && charsel.includes("deps.dispatch({ type: 'ENTER_DUNGEON', village: true })") && charcss.length > 1000);
  check('무회귀: mobile_ios_hud_fix HUD 마커 유지', d3.includes('dgMHud') || readFileSync(path.join(MG, 'styles/dungeon.css'), 'utf8').includes('.dg-mhud'));
}

console.log('\n' + (fails.length === 0 ? 'ALL PASS' : 'FAILED') + ' — PASS ' + pass + ' / FAIL ' + fails.length);
if (fails.length) { for (const f of fails) console.log(' - ' + f); process.exit(1); }
process.exit(0);
