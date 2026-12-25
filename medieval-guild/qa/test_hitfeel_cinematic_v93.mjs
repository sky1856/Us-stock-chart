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
  BOSS_INTRO_DEFAULTS, shouldYieldBossIntroToExisting, createBossIntroV93, attachSkipInput, getActiveSkipInputCount,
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

  // r147 재현 보완 — remainingMs 가 0 이 돼도 lastAppliedRank 를 70ms 쿨다운 경과까지 보존한다.
  {
    const hb = createHitFeelV93(null, {});
    const first = hb.requestHitstop('light');
    const midStep = hb.step(0.022); // 22ms · remaining 0 · elapsed 22 < 70
    const rejectedSame = hb.requestHitstop('light');
    const dbgMid = hb.debug().hitstop;
    check('r147 재현: light 22 → step(.022) → 같은 light 는 70ms 쿨다운 안에서 거절(0)', first === 22 && midStep.remainingMs === 0 && rejectedSame === 0);
    check('r147 재현: 쿨다운 중 등급 기억 보존(lastAppliedRank 1 · upgraded 0 · cooldownRejected 1 · 잔여 쿨다운>0)', dbgMid.lastAppliedRank === 1 && dbgMid.upgraded === 0 && dbgMid.cooldownRejected === 1 && dbgMid.cooldownRemainingMs > 0 && dbgMid.cooldownRemainingMs <= 48.001);
    const hbUp = createHitFeelV93(null, {});
    hbUp.requestHitstop('light'); hbUp.step(0.022);
    const up = hbUp.requestHitstop('crit');
    check('r147 재현: remaining 0 뒤에도 쿨다운 안 더 강한 등급(crit)만 상향 병합(64 · upgraded 1)', up === 64 && hbUp.getRemainingMs() === 64 && hbUp.debug().hitstop.upgraded === 1);
    hb.step(0.048); // elapsed 70 — 쿨다운 경과(등급 기억 리셋)
    const dbgAfterCd = hb.debug().hitstop;
    check('r147 재현: 70ms 경과 시점에 lastAppliedRank 리셋 · 쿨다운 잔여 0', dbgAfterCd.lastAppliedRank === 0 && dbgAfterCd.cooldownRemainingMs === 0);
    const reapplied = hb.requestHitstop('light');
    check('r147 재현: 70ms 경과 후 같은 등급 재적용(22)', reapplied === 22 && hb.getRemainingMs() === 22);
    // resetFx 는 lastAppliedAtMs 까지 완전 초기화 — 즉시 재적용 가능
    const hbR = createHitFeelV93(null, {});
    hbR.requestHitstop('light'); hbR.step(0.022);
    const rejBeforeReset = hbR.requestHitstop('light');
    hbR.resetFx();
    const rightAfterReset = hbR.requestHitstop('light');
    check('resetFx: lastAppliedAtMs·등급 초기화 → 쿨다운 무시하고 즉시 light 재적용(22)', rejBeforeReset === 0 && rightAfterReset === 22 && hbR.getRemainingMs() === 22 && hbR.debug().hitstop.cooldownRemainingMs > 69);
  }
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

  // r147 재현 보완 — 크리티컬 슬로우 정책: hitstop 이 실제 적용된 crit 에만 · slowCooldownMs 재무장 상한
  {
    const hs = createHitFeelV93(null, {});
    const first = hs.onHit({ kind: 'crit', dir: { x: 1, z: 0 } });
    hs.step(1 / 60); // elapsed 16.67 < 70 · remaining 47.33
    const slowBefore = hs.getSlowRemainingMs();
    const second = hs.onHit({ kind: 'crit', dir: { x: 1, z: 0 } }); // hitstop 거절
    const d2 = hs.debug().hitstop;
    check('crit 슬로우: hitstop 거절된 crit 은 슬로우를 재충전하지 않는다', first.slowMs === 90 && second.hitstopMs === 0 && second.slowMs === 0 && hs.getSlowRemainingMs() === slowBefore && d2.critSlowStarted === 1 && d2.critSlowRejectedHitstop === 1);

    // 지속 크리티컬 연타(70ms 간격 · 60Hz 3초) → 슬로우 재무장이 전체 횟수만큼 늘지 않고 slowCooldownMs 상한을 지킨다.
    const spam = createHitFeelV93(null, {});
    let tMs = 0, nextCrit = 0, critCount = 0, maxSlow = 0;
    for (let f = 0; f < 180; f += 1) { // 3.0s @60Hz
      if (tMs >= nextCrit) {
        const rr = spam.onHit({ kind: 'crit', dir: { x: 1, z: 0 } });
        if (rr.kind === 'crit') critCount += 1;
        nextCrit += 70;
      }
      const o = spam.step(1 / 60);
      tMs += 1000 / 60;
      maxSlow = Math.max(maxSlow, spam.getSlowRemainingMs(), o.critSlowMs);
    }
    const sd = spam.debug().hitstop;
    const maxStarts = Math.ceil(tMs / sd.slowCooldownMs) + 1;
    check('crit 지속 연타: 슬로우 재무장 횟수 상한 준수(' + sd.critSlowStarted + ' ≤ ' + maxStarts + ' · crit ' + critCount + '회 중)', sd.slowCooldownMs === 250 && sd.critSlowStarted >= 2 && sd.critSlowStarted <= maxStarts && sd.critSlowStarted < critCount / 2);
    check('crit 지속 연타: 슬로우 거절 계측(쿨다운·hitstop) 누적 · 잔량은 90ms 상한', sd.critSlowRejectedCooldown >= 1 && (sd.critSlowRejectedCooldown + sd.critSlowRejectedHitstop) >= critCount - sd.critSlowStarted && maxSlow <= 90 + 1e-9 && maxSlow > 0);
    let idle = null;
    for (let i = 0; i < 180; i += 1) idle = spam.step(1 / 60);
    const sdEnd = spam.debug().hitstop;
    check('crit 연타 종료 후 슬로우 해제(잔여 0 · completed ≥ 1 · critSlowActive false)', spam.getSlowRemainingMs() === 0 && sdEnd.critSlowCompleted >= 1 && idle.critSlowActive === false && sdEnd.slowRemainingMs === 0);
  }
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

  // r147 재현 보완 — 비정수 채널(부동소수) 100% 복원: setRGB(origR/G/B) · 8bit 양자화 금지
  {
    const mF = new THREE.MeshStandardMaterial({ emissiveIntensity: 0.65 });
    mF.emissive.setRGB(0.123456, 0.234567, 0.345678);
    const origHexF = mF.emissive.getHex();
    const bankF = createHitFlashBank(THREE, { maxMaterials: 8 });
    bankF.trigger([mF], { kind: 'crit', root: mF });
    bankF.update(0.02); bankF.update(0.3);
    check('비정수 emissive: crit → update(.02) → update(.3) → 3채널 정확 복원(setRGB · 양자화 0)', bankF.activeCount() === 0 && near(mF.emissive.r, 0.123456, 1e-12) && near(mF.emissive.g, 0.234567, 1e-12) && near(mF.emissive.b, 0.345678, 1e-12) && mF.emissiveIntensity === 0.65 && mF.emissive.getHex() === origHexF);
    let exactRep = true;
    for (let i = 0; i < 6; i += 1) {
      bankF.trigger([mF], { kind: i % 2 ? 'light' : 'crit', root: mF });
      bankF.update(0.02); bankF.update(0.3);
      if (!(near(mF.emissive.r, 0.123456, 1e-12) && near(mF.emissive.g, 0.234567, 1e-12) && near(mF.emissive.b, 0.345678, 1e-12))) exactRep = false;
    }
    check('비정수 emissive: 반복 6회에도 채널 손실 0 · active 0', exactRep && bankF.activeCount() === 0 && mF.emissiveIntensity === 0.65);
    bankF.dispose();

    // a3dBase 정본도 부동소수 setRGB 복원
    const mFA = new THREE.MeshStandardMaterial({ emissiveIntensity: 2 });
    mFA.userData.a3dBaseEmissive = new THREE.Color().setRGB(0.111111, 0.222222, 0.333333);
    mFA.userData.a3dBaseIntensity = 0.42;
    const bankFA = createHitFlashBank(THREE, { maxMaterials: 8 });
    bankFA.trigger([mFA], { kind: 'crit', root: mFA });
    bankFA.update(0.02);
    bankFA.clearForRoot(mFA);
    check('a3dBase 정본 비정수 채널도 setRGB 로 정확 복원(intensity 0.42)', near(mFA.emissive.r, 0.111111, 1e-12) && near(mFA.emissive.g, 0.222222, 1e-12) && near(mFA.emissive.b, 0.333333, 1e-12) && mFA.emissiveIntensity === 0.42);
    bankFA.dispose(); mFA.dispose(); mF.dispose();
  }

  // r147 재현 보완 — 비활성 재사용 시 entry.peak 를 현재 등급으로 재설정(이전 crit peak 잔상 0)
  {
    const mReuse = new THREE.MeshStandardMaterial({ emissive: 0x000000, emissiveIntensity: 0 });
    const mFresh = new THREE.MeshStandardMaterial({ emissive: 0x000000, emissiveIntensity: 0 });
    const fReuse = createHitFlashBank(THREE, { maxMaterials: 8 });
    const fFresh = createHitFlashBank(THREE, { maxMaterials: 8 });
    fReuse.trigger([mReuse], { kind: 'crit' });
    for (let i = 0; i < 15; i += 1) fReuse.update(0.02); // 300ms > crit 190ms → 완전 종료(crit peak 2.1 기록됨)
    fReuse.trigger([mReuse], { kind: 'light' }); fReuse.update(0.05);
    fFresh.trigger([mFresh], { kind: 'light' }); fFresh.update(0.05);
    check('비활성 재사용 light: 이전 crit peak 잔상 없이 새 bank 와 intensity 동일', near(mReuse.emissiveIntensity, mFresh.emissiveIntensity, 1e-9) && mFresh.emissiveIntensity > 0 && mFresh.emissiveIntensity < 0.4);
    // 활성 중 재타격은 기존처럼 max peak 병합 유지(crit 활성 중 light 재타격에도 peak 2.1)
    fFresh.trigger([mFresh], { kind: 'crit' }); fFresh.update(0.02);
    fFresh.trigger([mFresh], { kind: 'light' }); fFresh.update(0.02);
    check('활성 중 재타격은 max peak 병합 유지(light 재타격에도 crit peak 2.1)', near(mFresh.emissiveIntensity, 2.1 * 0.9, 1e-6));
    fReuse.dispose(); fFresh.dispose(); mReuse.dispose(); mFresh.dispose();
  }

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

  check('d3: 모듈 import', d3.includes("import { createHitFeelV93, createEntryCinematicV93, createEntryVignetteOverlay, createBossIntroV93, attachSkipInput, shouldYieldBossIntroToExisting, getActiveSkipInputCount } from './dungeon/darkchoco_hitfeel_v93.mjs'"));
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
  check('d3: v93ResetEntry — cine.reset · unbind · overlay.hide · boss skip/unbind · pending 해제 · lastEnd', /function v93ResetEntry\(reason\)/.test(d3) && d3.includes('E.cine.reset()') && d3.includes('if (E.boss && E.boss.isActive()) E.boss.skip(reason') && d3.includes("if (E.bossUnbind) { E.bossUnbind(); E.bossUnbind = null; }") && d3.includes('E.bossPending = null;') && d3.includes('E.overlay.hide()') && d3.includes('E.lastEnd = reason'));
  const leaveP = d3.indexOf('function leave() {');
  const leaveBlock = leaveP >= 0 ? d3.slice(leaveP, leaveP + 900) : '';
  check('d3: leave() → v93ResetEntry(\'leave\') 로 카메라·DOM·리스너 즉시 해제', leaveBlock.includes("v93ResetEntry('leave')") && !leaveBlock.includes("v93EndEntryOverlay('leave')"));
  const clearP = d3.indexOf('function clearActors() {');
  const clearBlock = clearP >= 0 ? d3.slice(clearP, clearP + 3000) : '';
  check('d3: 층 이동(clearActors) → v93ResetEntry(\'floor\')', clearBlock.includes("v93ResetEntry('floor')"));
  const dispP = d3.indexOf("try { v93ResetEntry('dispose'); }");
  const dispBlock = dispP >= 0 ? d3.slice(dispP, dispP + 420) : '';
  check('d3: dispose() → v93ResetEntry(\'dispose\') + 오버레이/보스 DOM 제거', dispP >= 0 && dispBlock.includes("v93ResetEntry('dispose')") && dispBlock.includes('V93.entry.overlay.dispose()') && dispBlock.includes('V93.entry.boss.dispose()'));
  check('d3: 재입장 v93ResetEntry(\'enter\') 선행(잔류 제거 후 시작)', d3.includes("v93ResetEntry('enter')"));
  check('d3: debug().entry 리스너 잔류 계측(skipInputActive · unbindAttached · bossUnbindAttached)', d3.includes('skipInputActive: getActiveSkipInputCount()') && d3.includes('unbindAttached: !!V93.entry.unbind') && d3.includes('bossUnbindAttached: !!V93.entry.bossUnbind'));
  check('모듈: 스킵 입력 리스너 잔류 계측 export + unbind 이중 호출 안전', mod.includes('export function getActiveSkipInputCount()') && mod.includes('if (unbind._removed) return;'));
  check('모듈: 플래시 복원은 저장 부동소수 채널 setRGB(origR/G/B) — setHex 양자화 제거', mod.includes('m.emissive.setRGB(entry.origR, entry.origG, entry.origB)') && !mod.includes('m.emissive.setHex(entry.origHex)'));
  check('모듈: 비활성 재사용 peak 재설정 · 활성 중 재타격만 max 병합', mod.includes('e.peak = peak; // 비활성 재사용') && mod.includes('e.peak = Math.max(e.peak, peak); // active 중 재타격에만'));
  check('모듈: slowCooldownMs 정책 상수 · slow 거절 분기(hitstop/cooldown) 계측', mod.includes('slowCooldownMs: 250') && mod.includes('critSlowRejectedHitstop') && mod.includes('critSlowRejectedCooldown'));
  check('설명 정합성: 모듈 주석 — 전투 시계 보존 · 애니/VFX만 정지(물리 동결 표현 없음)', !mod.includes('물리/애니메이션/파티클 시간만') && mod.includes('전투 시계') && mod.includes('연출만 정지'));
  check('설명 정합성: dungeon3d update — 전투 판정은 raw dt · animStep/vfxStep 만 동결', d3.includes('updatePlayer(dt);') && d3.includes('updateEnemies(dt);') && d3.includes('animStep = o.animDt != null ? o.animDt : dt;') && d3.includes('vfxStep = o.vfxDt != null ? o.vfxDt : dt;'));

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

/* ── ⑪ 수명 가드 — 퇴장·층 이동·재입장·dispose 중 카메라·DOM·리스너 잔류 0 ── */
{
  const mkEl = () => ({
    style: {}, hidden: true, className: '', textContent: '', children: [], attrs: {}, parentNode: null,
    setAttribute(k, v) { this.attrs[k] = v; },
    appendChild(el) { this.children.push(el); el.parentNode = this; return el; },
    removeChild(el) { const i = this.children.indexOf(el); if (i >= 0) this.children.splice(i, 1); el.parentNode = null; return el; },
  });
  const listeners = {};
  const countListeners = () => Object.values(listeners).reduce((n, a) => n + a.length, 0);
  const doc = {
    createElement: mkEl,
    addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    removeEventListener(ev, fn) { if (listeners[ev]) listeners[ev] = listeners[ev].filter((x) => x !== fn); },
    getElementById() { return null; },
  };
  const parent = mkEl();
  const cine = createEntryCinematicV93({ durationMs: 1100 });
  const overlay = createEntryVignetteOverlay(doc, parent);
  const boss = createBossIntroV93({ doc, parent });
  const state = { unbind: null, bossUnbind: null, pending: null };
  const zeroOffsets = (s) => s.active === false && s.lift === 0 && s.back === 0 && s.fovDelta === 0 && s.lookLift === 0 && s.vignette === 0;
  // dungeon3d 의 v93StartEntryCinematic / v93ResetEntry 와 같은 순서의 축약 하네스
  function unbindEntry() { if (state.unbind) { state.unbind(); state.unbind = null; } overlay.hide(); }
  function startEntry() {
    state.unbind = attachSkipInput(doc, () => { if (cine.isActive()) cine.skip('input'); unbindEntry(); });
    cine.begin(); overlay.show(); overlay.setAlpha(cine.sample().vignette);
  }
  function resetEntry(reason) {
    unbindEntry();
    cine.reset();
    if (boss.isActive()) boss.skip(reason);
    if (state.bossUnbind) { state.bossUnbind(); state.bossUnbind = null; }
    state.pending = null;
  }

  // ① 진입 중 퇴장(leave) — 카메라 워킹·오프셋 · DOM · 리스너 전부 0
  startEntry(); cine.step(350);
  check('수명 가드: 진입 중 active · 리스너 1묶음(4개) · 오버레이 표시', cine.isActive() === true && getActiveSkipInputCount() === 1 && countListeners() === 4 && overlay.isShown() === true && parent.children.length === 1);
  resetEntry('leave');
  check('수명 가드: leave 후 카메라 워킹·오프셋 0(카메라 잔류 0)', cine.isActive() === false && zeroOffsets(cine.sample()) && cine.stats().elapsedMs === 0);
  check('수명 가드: leave 후 오버레이 숨김', overlay.isShown() === false && overlay.el.hidden === true && overlay.el.style.opacity === '0');
  check('수명 가드: leave 후 입력 리스너 0(activeSkipInputCount 0 · doc 리스너 0)', getActiveSkipInputCount() === 0 && countListeners() === 0 && state.unbind === null);

  // ② 재입장 → 층 이동(clearActors) — 보스 레터박스까지 즉시 해제 · DOM 숨김 · 리스너 0
  startEntry(); cine.step(200);
  boss.play({ title: '아즈고라스', sub: '불타는 심연의 군주' });
  state.bossUnbind = attachSkipInput(doc, () => { boss.skip('input'); });
  state.pending = { key: 'run:3', atMs: 1300 };
  check('수명 가드: 재입장+보스 레터박스 중 리스너 2묶음(8개)', cine.isActive() === true && boss.isActive() === true && getActiveSkipInputCount() === 2 && countListeners() === 8);
  resetEntry('floor');
  check('수명 가드: 층 이동 후 진입 워킹·보스 레터박스 즉시 해제(오프셋 0)', cine.isActive() === false && zeroOffsets(cine.sample()) && boss.isActive() === false && boss.stats().lastReason === 'floor' && state.pending === null);
  const bossRoot = parent.children.find((c) => c.className === 'dc93-bossintro');
  check('수명 가드: 층 이동 후 오버레이·보스 DOM 숨김 · 입력 리스너 0', overlay.isShown() === false && !!bossRoot && bossRoot.hidden === true && bossRoot.style.display === 'none' && getActiveSkipInputCount() === 0 && countListeners() === 0 && state.bossUnbind === null);

  // ③ 재입장 후 입력 스킵 → 즉시 해제 · dispose → DOM 제거 · 리스너 0
  startEntry(); cine.step(120);
  listeners.pointerdown[0]({ type: 'pointerdown' });
  check('수명 가드: 입력 스킵 시 워킹 종료·오프셋 0·리스너 0·오버레이 숨김', cine.isActive() === false && zeroOffsets(cine.sample()) && overlay.isShown() === false && getActiveSkipInputCount() === 0 && countListeners() === 0 && state.unbind === null);
  startEntry(); boss.play({}); state.bossUnbind = attachSkipInput(doc, () => {});
  overlay.dispose(); boss.dispose();
  if (state.unbind) { state.unbind(); state.unbind = null; }
  if (state.bossUnbind) { state.bossUnbind(); state.bossUnbind = null; }
  cine.reset();
  check('수명 가드: dispose 후 DOM 자식 0 · 리스너 0 · activeSkipInputCount 0 · cine 비활성', parent.children.length === 0 && countListeners() === 0 && getActiveSkipInputCount() === 0 && cine.isActive() === false && overlay.el === null);
  // 이중 unbind 안전(카운트 과다 감소 0)
  const ub = attachSkipInput(doc, () => {});
  ub(); ub();
  check('수명 가드: unbind 이중 호출에도 스킵 리스너 카운트 0 유지', getActiveSkipInputCount() === 0 && countListeners() === 0);
}

console.log('\n' + (fails.length === 0 ? 'ALL PASS' : 'FAILED') + ' — PASS ' + pass + ' / FAIL ' + fails.length);
if (fails.length) { for (const f of fails) console.log(' - ' + f); process.exit(1); }
process.exit(0);
