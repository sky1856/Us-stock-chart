// test_daynight_cycle.js — 《꺼져가는 등불의 순례》 1막 다크엔진 「밤낮 사이클 & 등불 자동 점등」 모듈 계약·동작 테스트
// 실행(medieval-guild 폴더에서):
//   node --experimental-default-type=module qa/test_daynight_cycle.js
//
// 검증 경계(헤드리스 — WebGL 렌더러·DOM 없이 실제 Three.js r169 객체로 검증):
//  A. export 계약 — createDayNightCycle · PHASES/PHASE_WINDOWS/PHASE_ORDER · NIGHT_EVENTS · 순수 함수 · 포맷터
//  B. 4시간대 경계 — morning [06:00,10:00) · day [10:00,16:30) · sunset [16:30,19:30) · night [19:30,06:00)
//  C. 등불·창문 곡선 — 낮 0(완전 소등) · 노을 0→0.65 은은하게 · 밤 1.0 환하게 · 새벽 소등 · 연속성 · alwaysOn 1.0
//  D. 시각 안전성 — NaN/Infinity/문자열/범위 밖(-5·25·48·1e9) 정규화, 상태 전체 유한수
//  E. 색온도 키프레임 — 낮 > 노을 > 밤 밝기 서열 · 16:30 태양 방향이 고향 마을 골든아워와 일치 · 하늘·안개 색 변화
//  F. HUD 포맷터 — clockText "HH:MM" · phaseLabelKo 아침/낮/노을/밤 · displayBadge "노을 17:40" · isNightEventOpen
//  G. createDayNightCycle — setHour/advance/setPhase/getState/applyToScene · 배율 옵션 · 재적용 누적 없음
//  H. applyToScene 실제 Three.js 객체 — DirectionalLight·HemisphereLight·AmbientLight·FogExp2/Fog·ShaderMaterial 하늘 ·
//     등불 PointLight(flickerEntry 포함)·발광 재질·글로우 스프라이트·창문 재질·alwaysOn 화덕(24시간 1.0)
//  I. 고향 마을(headless createHometown3D) 통합 — 미리보기와 같은 바인딩으로 낮 등불 0 · 밤 등불 1 · 화덕 유지
//  J. 소스 위생 — 금지 토큰 0 · 의존성 0(정적 import 0) · Math.random 0 · 파일 크기
//  K. 미리보기 HTML 계약 — 4시간대 버튼·슬라이더·앤틱골드 시계 뱃지·QA 프로브·safe-area·reduced-motion
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as THREE from '../vendor/three/three.module.min.js';
import * as DN from '../src/act1/act1_daynight_cycle.js';
import * as H3D from '../src/act1/act1_hometown_darkengine.js';

const {
  createDayNightCycle, sampleHour, normalizeHour, getPhaseForHour, getLanternIntensity, getWindowIntensity,
  formatClock, formatHud, lerpHex, hexToCss, PHASES, PHASE_WINDOWS, PHASE_ORDER, NIGHT_EVENTS, KEYFRAMES,
  MODULE_ID, MODULE_VERSION, DAY_HOURS, DEFAULT_HOUR, SUNSET_LANTERN_PEAK, ALWAYS_ON
} = DN;

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..'); // medieval-guild/
const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');
const SRC = read('src/act1/act1_daynight_cycle.js');
const HTML = read('daynight-preview.html');

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) pass += 1;
  else { fail += 1; failures.push(name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); console.log('FAIL: ' + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : '')); }
}
function section(t) { console.log('\n── ' + t); }
const near = (a, b, eps) => Math.abs(a - b) <= eps;

/* ═══════════ A. export 계약 ═══════════ */
section('A. export 계약');
{
  check('MODULE_ID / MODULE_VERSION', MODULE_ID === 'act1_daynight_cycle' && MODULE_VERSION === '1.0.0');
  check('createDayNightCycle 함수 export · default 동일', typeof createDayNightCycle === 'function' && DN.default === createDayNightCycle);
  check('순수 함수 export — sampleHour · normalizeHour · getPhaseForHour · getLanternIntensity · getWindowIntensity', [sampleHour, normalizeHour, getPhaseForHour, getLanternIntensity, getWindowIntensity].every((f) => typeof f === 'function'));
  check('포맷터 export — formatClock · formatHud', typeof formatClock === 'function' && typeof formatHud === 'function');
  check('단일 기준표 — PHASES 4종 · PHASE_ORDER 4 · PHASE_WINDOWS 4 (동결)', Object.keys(PHASES).sort().join(',') === 'day,morning,night,sunset' && PHASE_ORDER.join(',') === 'morning,day,sunset,night' && Object.keys(PHASE_WINDOWS).length === 4 && Object.isFrozen(PHASES) && Object.isFrozen(PHASE_ORDER) && Object.isFrozen(PHASE_WINDOWS));
  check('시간대 창 — morning 6~10 · day 10~16.5 · sunset 16.5~19.5 · night 19.5~6(자정 넘김)', PHASE_WINDOWS.morning.start === 6 && PHASE_WINDOWS.morning.end === 10 && PHASE_WINDOWS.day.start === 10 && PHASE_WINDOWS.day.end === 16.5 && PHASE_WINDOWS.sunset.start === 16.5 && PHASE_WINDOWS.sunset.end === 19.5 && PHASE_WINDOWS.night.start === 19.5 && PHASE_WINDOWS.night.end === 6 && PHASE_WINDOWS.night.wraps === true);
  check('시간대 한글 라벨 — 아침 · 낮 · 노을 · 밤 + 아이콘', PHASES.morning.labelKo === '아침' && PHASES.day.labelKo === '낮' && PHASES.sunset.labelKo === '노을' && PHASES.night.labelKo === '밤' && PHASES.morning.icon === '🌅' && PHASES.day.icon === '☀️' && PHASES.sunset.icon === '🌇' && PHASES.night.icon === '🌙');
  check('밤 이벤트 해금 신호 — 밤의 전령 · 모닥불 뒷소문', Array.isArray(NIGHT_EVENTS) && NIGHT_EVENTS.includes('밤의 전령') && NIGHT_EVENTS.includes('모닥불 뒷소문') && Object.isFrozen(NIGHT_EVENTS));
  check('상수 — DAY_HOURS 24 · SUNSET_LANTERN_PEAK 0.65 · ALWAYS_ON 1 · DEFAULT_HOUR 유효', DAY_HOURS === 24 && SUNSET_LANTERN_PEAK === 0.65 && ALWAYS_ON === 1 && DEFAULT_HOUR >= 0 && DEFAULT_HOUR < 24);
  check('KEYFRAMES — 0시~24시 단조 증가 · 0시=24시 동일 프로필 · 16.5 노을 키프레임 존재', Array.isArray(KEYFRAMES) && KEYFRAMES.length >= 8 && KEYFRAMES[0].h === 0 && KEYFRAMES[KEYFRAMES.length - 1].h === 24 && KEYFRAMES.every((k, i) => i === 0 || k.h > KEYFRAMES[i - 1].h) && KEYFRAMES.some((k) => k.h === 16.5));
  check('lerpHex · hexToCss', lerpHex(0x000000, 0xffffff, 0.5) === 0x808080 && hexToCss(0x0a1022) === '#0a1022' && hexToCss(0xffffff) === '#ffffff');
  check('mulHex — 색 곱(흰색×틴트=틴트 · 검정×틴트=검정)', DN.mulHex(0xffffff, 0x2f3a5c) === 0x2f3a5c && DN.mulHex(0x000000, 0x2f3a5c) === 0x000000);
}

/* ═══════════ B. 4시간대 경계 ═══════════ */
section('B. 4시간대 경계');
{
  const cases = [
    [0, 'night'], [5.99, 'night'], [6.0, 'morning'], [7.5, 'morning'], [9.99, 'morning'],
    [10.0, 'day'], [12.5, 'day'], [16.49, 'day'], [16.5, 'sunset'], [17.67, 'sunset'],
    [19.49, 'sunset'], [19.5, 'night'], [22.0, 'night'], [23.99, 'night']
  ];
  check('경계 시각 14개 판정', cases.every(([h, p]) => getPhaseForHour(h) === p), cases.filter(([h, p]) => getPhaseForHour(h) !== p));
  check('sampleHour().phase == getPhaseForHour() (0.25h 간격 전수)', (() => {
    for (let h = 0; h < 24; h += 0.25) if (sampleHour(h).phase !== getPhaseForHour(h)) return false;
    return true;
  })());
  check('setPhase 앵커가 각 시간대 안에 있다', PHASE_ORDER.every((k) => getPhaseForHour(PHASES[k].anchor) === k));
  check('isNightEventOpen — night 에서만 true', [6.2, 10, 16.6, 18, 19.4].every((h) => sampleHour(h).isNightEventOpen === false) && [19.5, 22, 23.9, 3].every((h) => sampleHour(h).isNightEventOpen === true));
}

/* ═══════════ C. 등불·창문 곡선 · alwaysOn ═══════════ */
section('C. 등불·창문 곡선');
{
  check('아침 [06:00,10:00) 등불 0 (완전 소등)', [6, 6.5, 8, 9.5, 9.99].every((h) => getLanternIntensity(h) === 0));
  check('낮 [10:00,16:30] 등불 0 (완전 소등)', [10, 11, 12.5, 15, 16, 16.5].every((h) => getLanternIntensity(h) === 0));
  check('노을 시작(16:30)은 0 — 아직 꺼짐', getLanternIntensity(16.5) === 0);
  check('노을 중간(17:00, 17:40, 18:00, 18:30)은 0 < x < 0.65 의 중간값', [17.0, 17.67, 18.0, 18.5].every((h) => { const v = getLanternIntensity(h); return v > 0 && v < 0.65; }), [17.0, 17.67, 18.0, 18.5].map((h) => +getLanternIntensity(h).toFixed(3)));
  check('노을 19:00 = 0.65 (은은하게 점등 상한)', near(getLanternIntensity(19.0), 0.65, 1e-9), getLanternIntensity(19.0));
  check('노을 마지막 30분(19:00→19:30) 0.65 → 1.0 연속', (() => { let prev = getLanternIntensity(19.0); for (let h = 19.01; h <= 19.5; h += 0.01) { const v = getLanternIntensity(h); if (v < prev - 1e-9 || v > 1.0 + 1e-9) return false; prev = v; } return near(getLanternIntensity(19.5), 1.0, 1e-9); })());
  check('밤 [19:30,05:00] 등불 1.0 (환하게 ON)', [19.5, 20, 21, 22, 23.99, 0, 1, 3, 4.5, 5.0].every((h) => getLanternIntensity(h) === 1.0));
  check('새벽 [05:00,06:00) 1.0 → 0 부드러운 소등', (() => { const a = getLanternIntensity(5.5); return a > 0 && a < 1 && near(getLanternIntensity(6.0), 0, 1e-12); })(), getLanternIntensity(5.5));
  check('창문 곡선 === 등불 곡선', (() => { for (let h = 0; h < 24; h += 0.1) if (getWindowIntensity(h) !== getLanternIntensity(h)) return false; return true; })());
  check('연속성 — 0.01h 간격 최대 점프 < 0.02 (하루 전체)', (() => {
    let mx = 0;
    for (let h = 0; h < 24; h += 0.01) mx = Math.max(mx, Math.abs(getLanternIntensity(h + 0.01) - getLanternIntensity(h)));
    const wrap = Math.abs(getLanternIntensity(0.0) - getLanternIntensity(23.99));
    return mx < 0.02 && wrap < 0.02;
  })());
  check('alwaysOnFires 배율은 모든 시각 1.0 (화덕·모닥불·벽난로 24시간)', (() => { for (let h = 0; h < 24; h += 0.5) if (sampleHour(h).alwaysOnFireIntensity !== 1.0) return false; return true; })());
  check('시간대 틴트 — 낮 흰색 · 밤 남색(어둡다) · 노을 따뜻함', sampleHour(12.5).tintHex === 0xffffff && sampleHour(22).tintHex === 0x2f3a5c && sampleHour(18).tintHex === 0xe8b898 && sampleHour(16.5).tintHex === 0xffffff);
}

/* ═══════════ D. 시각 안전성 ═══════════ */
section('D. 시각 안전성');
{
  check('범위 밖 감싸기 — -5→19 · 25→1 · 48→0 · 24→0 · -24→0', normalizeHour(-5) === 19 && normalizeHour(25) === 1 && normalizeHour(48) === 0 && normalizeHour(24) === 0 && normalizeHour(-24) === 0);
  check('NaN·Infinity·문자열·undefined → 0 (예외 없음)', [NaN, Infinity, -Infinity, 'abc', '', undefined, null, {}, []].every((v) => normalizeHour(v) === 0));
  check('숫자 문자열은 시각으로 읽는다 — "17.5" → 17.5', normalizeHour('17.5') === 17.5);
  check('이상한 시각에도 sampleHour/getLanternIntensity NaN 없음', [NaN, Infinity, -Infinity, -100, 1e9, 'x', undefined].every((h) => {
    const s = sampleHour(h), li = getLanternIntensity(h);
    const nums = [s.hour, s.lanternIntensity, s.windowIntensity, s.sun.intensity, s.sun.dirX, s.sun.dirY, s.sun.dirZ, s.hemi.intensity, s.fog.density, s.ambient.intensity];
    return Number.isFinite(li) && nums.every(Number.isFinite) && s.hour >= 0 && s.hour < 24;
  }));
  check('getState() 전체 숫자 필드 유한 — NaN 시각으로 만들어도', (() => {
    const dn = createDayNightCycle({ hour: NaN });
    const st = dn.getState();
    const walk = (o) => {
      if (typeof o === 'number') return Number.isFinite(o);
      if (o && typeof o === 'object') return Object.values(o).every(walk);
      return true;
    };
    return walk(st) && st.hour === 0;
  })());
}

/* ═══════════ E. 색온도 키프레임 ═══════════ */
section('E. 색온도 키프레임');
{
  const sM = sampleHour(7.5), sD = sampleHour(12.5), sS = sampleHour(18.0), sN = sampleHour(22.0);
  check('밝기 서열 — 낮 > 노을 > 밤 (태양 세기)', sD.sun.intensity > sS.sun.intensity && sS.sun.intensity > sN.sun.intensity, [sD.sun.intensity, sS.sun.intensity, sN.sun.intensity]);
  check('밝기 서열 — 낮 > 노을 > 밤 (반구광 세기)', sD.hemi.intensity > sS.hemi.intensity && sS.hemi.intensity > sN.hemi.intensity, [sD.hemi.intensity, sS.hemi.intensity, sN.hemi.intensity]);
  check('아침도 낮보다 낮은 세기 (해가 막 뜬 때)', sM.sun.intensity < sD.sun.intensity && sM.sun.intensity > sN.sun.intensity, [sM.sun.intensity, sD.sun.intensity]);
  check('16:30 노을 태양 방향 == 고향 마을 기존 골든아워 (0.50,0.35,0.66) 정규화', (() => {
    const s = sampleHour(16.5);
    const L = Math.hypot(0.50, 0.35, 0.66);
    return near(s.sun.dirX, 0.50 / L, 1e-3) && near(s.sun.dirY, 0.35 / L, 1e-3) && near(s.sun.dirZ, 0.66 / L, 1e-3);
  })());
  check('16:30 하늘·안개·반구광이 고향 마을 기존 황혼 팔레트와 일치', (() => {
    const s = sampleHour(16.5);
    return s.sky.topHex === 0x6a92c8 && s.sky.midHex === 0xf6bc90 && s.sky.horizonHex === 0xffdfae && s.sky.groundHex === 0xeab98c && s.fog.hex === 0xf2bb88 && near(s.fog.density, 0.0066, 1e-9) && s.hemi.skyHex === 0xbdd4f2 && s.hemi.groundHex === 0x8f6f4c && near(s.hemi.intensity, 1.28, 1e-9) && near(s.sun.intensity, 3.5, 1e-9);
  })());
  check('하늘 4색 · 안개 · 태양 색이 시간대마다 다르다', sD.sky.topHex !== sS.sky.topHex && sS.sky.topHex !== sN.sky.topHex && sD.fog.hex !== sN.fog.hex && sD.sun.hex !== sN.sun.hex);
  check('낮 하늘은 밤 하늘보다 밝다 (루마)', (() => {
    const lum = (hex) => ((hex >> 16) & 255) * 0.2126 + ((hex >> 8) & 255) * 0.7152 + (hex & 255) * 0.0722;
    return lum(sD.sky.topHex) > lum(sN.sky.topHex) + 60 && lum(sD.sky.midHex) > lum(sN.sky.midHex) + 60;
  })());
  check('밤 하늘 글로우 방향은 지평선 아래 (따뜻한 태양 글로우 꺼짐)', sN.sun.glow === 0 && sN.sun.glowDirY < -0.9 && sampleHour(12.5).sun.glowDirY > 0.5);
  check('태양 방향은 하루 동안 연속적으로 움직인다 (최대 점프 < 0.08)', (() => {
    let mx = 0, prev = sampleHour(0).sun;
    for (let h = 0.1; h < 24; h += 0.1) { const c = sampleHour(h).sun; mx = Math.max(mx, Math.hypot(c.dirX - prev.dirX, c.dirY - prev.dirY, c.dirZ - prev.dirZ)); prev = c; }
    return mx < 0.08;
  })(), (() => { let mx = 0, prev = sampleHour(0).sun; for (let h = 0.1; h < 24; h += 0.1) { const c = sampleHour(h).sun; mx = Math.max(mx, Math.hypot(c.dirX - prev.dirX, c.dirY - prev.dirY, c.dirZ - prev.dirZ)); prev = c; } return +mx.toFixed(3); })());
  check('0시와 24시 프로필 동일 (자정 이음매)', (() => {
    const a = sampleHour(0), b = sampleHour(23.999);
    return a.sky.topHex === b.sky.topHex && a.sun.hex === b.sun.hex && a.fog.hex === b.fog.hex && near(a.sun.intensity, b.sun.intensity, 0.01);
  })());
}

/* ═══════════ F. HUD 포맷터 ═══════════ */
section('F. HUD 포맷터');
{
  check('formatClock — 17.6667 → "17:40"', formatClock(17.6667) === '17:40', formatClock(17.6667));
  check('formatClock — 6.25 → "06:15" · 0 → "00:00" · 12 → "12:00" · 23.99 → "23:59"', formatClock(6.25) === '06:15' && formatClock(0) === '00:00' && formatClock(12) === '12:00' && formatClock(23.99) === '23:59');
  check('formatClock — NaN 안전 ("00:00")', formatClock(NaN) === '00:00' && formatClock(undefined) === '00:00');
  const h1 = formatHud(17.6667), h2 = formatHud(22), h3 = formatHud(7.5), h4 = formatHud(12.5);
  check('formatHud 17:40 — displayBadge "노을 17:40" · clockText "17:40" · phaseLabelKo "노을" · isNightEventOpen false', h1.clockText === '17:40' && h1.phaseLabelKo === '노을' && h1.displayBadge === '노을 17:40' && h1.isNightEventOpen === false);
  check('formatHud 라벨 — 아침/낮/노을/밤 + 아이콘', h3.phaseLabelKo === '아침' && h3.phaseIcon === '🌅' && h4.phaseLabelKo === '낮' && h4.phaseIcon === '☀️' && h1.phaseLabelKo === '노을' && h1.phaseIcon === '🌇' && h2.phaseLabelKo === '밤' && h2.phaseIcon === '🌙');
  check('formatHud 밤 — displayBadge "밤 22:00" · isNightEventOpen true (boolean)', h2.clockText === '22:00' && h2.displayBadge === '밤 22:00' && h2.isNightEventOpen === true);
  check('formatHud 반환 형식 — 문자열 clockText / phaseLabelKo / displayBadge + boolean', [h1, h2, h3, h4].every((h) => typeof h.clockText === 'string' && /^\d{2}:\d{2}$/.test(h.clockText) && ['아침', '낮', '노을', '밤'].includes(h.phaseLabelKo) && h.displayBadge === h.phaseLabelKo + ' ' + h.clockText && typeof h.isNightEventOpen === 'boolean'));
}

/* ═══════════ G. createDayNightCycle 상태 머신 ═══════════ */
section('G. createDayNightCycle');
{
  const dn = createDayNightCycle({ hour: 12 });
  let st = dn.getState();
  check('초기 상태 — hour 12 · phase day · displayBadge "낮 12:00" · isNightEventOpen false', st.hour === 12 && st.phase === 'day' && st.displayBadge === '낮 12:00' && st.clockText === '12:00' && st.isNightEventOpen === false);
  check('getState() HUD 필드 — clockText · phaseLabelKo · displayBadge · isNightEventOpen', typeof st.clockText === 'string' && typeof st.phaseLabelKo === 'string' && typeof st.displayBadge === 'string' && typeof st.isNightEventOpen === 'boolean');
  check('getState() 점등 필드 — lanternIntensity 0 · windowIntensity 0 · alwaysOnFireIntensity 1', st.lanternIntensity === 0 && st.windowIntensity === 0 && st.alwaysOnFireIntensity === 1 && st.lanterns.on === false && st.windows.on === false && st.alwaysOnFires.alwaysOn === true);
  st = dn.setHour(22);
  check('setHour(22) → night · lantern 1 · window 1 · isNightEventOpen true · displayBadge "밤 22:00"', st.phase === 'night' && st.lanternIntensity === 1 && st.windowIntensity === 1 && st.lanterns.on === true && st.isNightEventOpen === true && st.displayBadge === '밤 22:00' && st.nightEvents.includes('밤의 전령'));
  st = dn.setHour(17.6667);
  check('setHour(17.67) → sunset 중간값 · displayBadge "노을 17:40"', st.phase === 'sunset' && st.lanternIntensity > 0 && st.lanternIntensity < 0.65 && st.displayBadge === '노을 17:40', st.displayBadge);
  st = dn.setHour(NaN);
  check('setHour(NaN) → 0시 night 안전', st.hour === 0 && st.phase === 'night' && st.lanternIntensity === 1);
  st = dn.setPhase('morning');
  check('setPhase("morning") → 아침 07:30 · 등불 0', st.phase === 'morning' && st.hour === 7.5 && st.lanternIntensity === 0 && st.isNightEventOpen === false);
  st = dn.setPhase('night');
  check('setPhase("night") → 밤 22:00 · 등불 1 · 밤 이벤트 열림', st.phase === 'night' && st.hour === 22 && st.lanternIntensity === 1 && st.isNightEventOpen === true);
  st = dn.setPhase('노을');
  check('setPhase 한글 라벨("노을") → 18:00 sunset', st.phase === 'sunset' && st.hour === 18);
  const before = dn.getState().hour;
  st = dn.setPhase('없는시간대');
  check('setPhase 알 수 없는 값 → 상태 유지', st.hour === before);
  st = dn.setHour(10);
  st = dn.setPhase('day');
  check('setPhase("day") → 12:30 · 등불 0', st.phase === 'day' && st.hour === 12.5 && st.lanternIntensity === 0);

  // advance
  const dn2 = createDayNightCycle({ hour: 12, dayLengthSeconds: 1440 });
  let s2 = dn2.advance(60); // 1게임시간
  check('advance(60초) — dayLengthSeconds 1440 에서 +1게임시간 (12:00 → 13:00)', near(s2.hour, 13, 1e-9) && s2.clockText === '13:00' && near(s2.elapsed, 60, 1e-9), [s2.hour, s2.clockText]);
  const hBefore = dn2.getState().hour;
  check('advance(NaN) · advance(-5) · advance(0) · advance("x") → 변화 없음', dn2.advance(NaN).hour === hBefore && dn2.advance(-5).hour === hBefore && dn2.advance(0).hour === hBefore && dn2.advance('x').hour === hBefore);
  s2 = dn2.advance(60 * 24); // 하루
  check('advance 하루(1440초) → 시각 제자리 · elapsed 누적', near(s2.hour, hBefore, 1e-6) && near(s2.elapsed, 60 + 60 * 24, 1e-6), [s2.hour, s2.elapsed]);
  const dn3 = createDayNightCycle({ hour: 23.75, dayLengthSeconds: 3600 });
  check('advance 자정 넘김 — 23:45 + 15게임분(37.5초) = 00:00 night', (() => { const s = dn3.advance(37.5); return near(s.hour, 0, 1e-6) && s.phase === 'night' && s.clockText === '00:00'; })(), dn3.getState().clockText);
  const dn4 = createDayNightCycle({ hour: 6, dayLengthSeconds: 3600, sunScale: 2 });
  check('옵션 sunScale — 태양 세기 2배', near(dn4.getState().sun.intensity, sampleHour(6).sun.intensity * 2, 1e-9));
  const dn5 = createDayNightCycle();
  check('기본 시각 DEFAULT_HOUR · 기본 하루 길이 1440초', dn5.getState().hour === DEFAULT_HOUR && dn5.getState().dayLengthSeconds === 1440);
}

/* ═══════════ H. applyToScene — 실제 Three.js 객체 ═══════════ */
section('H. applyToScene — Three.js 객체');
{
  const sun = new THREE.DirectionalLight(0xffffff, 3.5);
  sun.target.position.set(-7, 0, 5);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1.28);
  const amb = new THREE.AmbientLight(0xffffff, 0.58);
  const fog = new THREE.FogExp2(0x000000, 0.0066);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: new THREE.Color(0) }, uMid: { value: new THREE.Color(0) },
      uHorizon: { value: new THREE.Color(0) }, uGround: { value: new THREE.Color(0) },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }
    },
    vertexShader: 'void main(){ gl_Position = vec4(position, 1.0); }',
    fragmentShader: 'void main(){ gl_FragColor = vec4(1.0); }'
  });
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 4, 2), skyMat);

  const lanternLight = new THREE.PointLight(0xffb45c, 11, 9.5, 1.9);
  const lanternEntry = { light: lanternLight, base: 11, speed: 8.3, phase: 1.7 };
  const lanternGlass = new THREE.MeshStandardMaterial({ color: 0x140d06, emissive: 0xffbe6a, emissiveIntensity: 2.4 });
  const glowMat = new THREE.SpriteMaterial({ color: 0xffb45c, transparent: true, opacity: 0.5 });
  glowMat.userData.baseOpacity = 0.5;
  const winMat = new THREE.MeshStandardMaterial({ color: 0x1c1712, emissive: 0xffffff, emissiveIntensity: 1.9 });
  const dimMat = new THREE.MeshStandardMaterial({ emissive: 0xffffff, emissiveIntensity: 0.75 });
  const darkGlowMat = new THREE.MeshStandardMaterial({ color: 0x101010, emissive: 0x000000, emissiveIntensity: 1.0 });
  const fireLight = new THREE.PointLight(0xff8a3c, 24, 15, 1.85);
  const fireEntry = { light: fireLight, base: 24, speed: 9.3, phase: 0.7, flicker: 0.2 };
  const embers = new THREE.MeshStandardMaterial({ emissive: 0xff8a3a, emissiveIntensity: 1.35 });
  const poolMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.22 });
  const tintMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });

  const dn = createDayNightCycle({ hour: 12 });
  const bindings = {
    sunLight: sun, hemiLight: hemi, ambientLight: amb, fog, skyDome: skyMesh,
    lanterns: [{ light: lanternLight, flickerEntry: lanternEntry }, { material: lanternGlass }, { material: glowMat }],
    windows: [winMat, dimMat, { material: darkGlowMat }],
    alwaysOnFires: [{ light: fireLight, flickerEntry: fireEntry }, { material: embers }, { material: poolMat, baseOpacity: 0.22 }],
    tintMaterials: [tintMat]
  };

  /* ── 낮 12:30 ── */
  dn.setHour(12.5);
  let st = dn.applyToScene(bindings);
  check('낮 — 등불 PointLight intensity 0 · visible false', lanternLight.intensity === 0 && lanternLight.visible === false);
  check('낮 — flickerEntry.base 0 (깜빡임 루프와 충돌 없음)', lanternEntry.base === 0, lanternEntry.base);
  check('낮 — 등불 유리 emissiveIntensity 0', lanternGlass.emissiveIntensity === 0);
  check('낮 — 등롱 글로우 스프라이트 opacity 0', glowMat.opacity === 0);
  check('낮 — 창문 불빛 emissiveIntensity 0 (전부)', winMat.emissiveIntensity === 0 && dimMat.emissiveIntensity === 0 && darkGlowMat.emissiveIntensity === 0);
  check('낮 — alwaysOn 화덕 점광 24 유지 · visible · flickerEntry.base 24 유지', fireLight.intensity === 24 && fireLight.visible === true && fireEntry.base === 24);
  check('낮 — alwaysOn 숯불 emissive 1.35 · 모닥불 빛풀 opacity 0.22 유지', embers.emissiveIntensity === 1.35 && poolMat.opacity === 0.22);
  check('낮 — 태양 세기 3.9(±0.1) · 색 한낮 흰빛', near(sun.intensity, 3.9, 0.1) && sun.color.getHex() === 0xfffaf0, [sun.intensity, sun.color.getHex().toString(16)]);
  check('낮 — 반구광 세기 1.36 · 하늘색/땅색 반영', near(hemi.intensity, 1.36, 0.01) && hemi.color.getHex() === 0xd6e8fc && hemi.groundColor.getHex() === 0x947c56);
  check('낮 — 앰비언트 색/세기 반영', amb.color.getHex() === 0x70655b && near(amb.intensity, 0.58, 0.01));
  check('낮 — 안개 색/밀도 반영', fog.color.getHex() === 0xd2e3f0 && near(fog.density, 0.0042, 1e-6));
  check('낮 — 하늘 uniform 4색 반영', skyMat.uniforms.uTop.value.getHex() === 0x4582d2 && skyMat.uniforms.uMid.value.getHex() === 0x86b8e8 && skyMat.uniforms.uHorizon.value.getHex() === 0xcfe6f8 && skyMat.uniforms.uGround.value.getHex() === 0xc2cfc6);
  check('낮 — 하늘 태양 글로우 방향이 위(양수 y)', skyMat.uniforms.uSunDir.value.y > 0.5);
  check('낮 — 태양 위치 = target + dir*72 거리 72', near(sun.position.distanceTo(sun.target.position), 72, 1e-6), sun.position.toArray());
  check('낮 — 시간대 틴트 재질 흰색 유지 · sun.intensity 반영 · 색 문자열', tintMat.color.getHex() === 0xffffff && near(st.sun.intensity, 3.9, 0.1) && /^#[0-9a-f]{6}$/.test(st.sun.hex));

  /* ── 노을 18:00 ── */
  dn.setHour(18.0);
  st = dn.applyToScene();
  const exp18 = getLanternIntensity(18.0);
  check('노을 18:00 — 등불 중간값(0 < x < 0.65) · base·intensity 동기', exp18 > 0 && exp18 < 0.65 && near(lanternLight.intensity, 11 * exp18, 1e-9) && near(lanternEntry.base, 11 * exp18, 1e-9) && lanternLight.visible === true, [exp18, lanternLight.intensity]);
  check('노을 18:00 — 창문 emissive 1.9 × 배율 · 등불 유리 2.4 × 배율 · 글로우 0.5 × 배율', near(winMat.emissiveIntensity, 1.9 * exp18, 1e-9) && near(lanternGlass.emissiveIntensity, 2.4 * exp18, 1e-9) && near(glowMat.opacity, 0.5 * exp18, 1e-9));
  check('노을 18:00 — alwaysOn 화덕은 그대로 24', fireLight.intensity === 24 && embers.emissiveIntensity === 1.35);
  check('노을 18:00 — 태양 주황빛 2.35 · 반구광 0.98', near(sun.intensity, 2.35, 1e-9) && sun.color.getHex() === 0xff9a58 && near(hemi.intensity, 0.98, 1e-9));
  check('노을 18:00 — 안개 주황 안개(밀도 0.0080)', fog.color.getHex() === 0xe39a66 && near(fog.density, 0.008, 1e-9));
  check('노을 18:00 — 틴트 재질 따뜻한 주황빛(0xe8b898) · state.tint', tintMat.color.getHex() === 0xe8b898 && st.tint === '#e8b898');

  /* ── 노을 19:00 (상한 0.65) ── */
  dn.setHour(19.0);
  dn.applyToScene();
  check('노을 19:00 — 등불 정확히 0.65 배율', near(lanternLight.intensity, 11 * 0.65, 1e-9) && near(winMat.emissiveIntensity, 1.9 * 0.65, 1e-9));

  /* ── 밤 22:00 ── */
  dn.setHour(22);
  st = dn.applyToScene();
  check('밤 — 등불 PointLight 11 (100%) · visible true · flickerEntry.base 11', lanternLight.intensity === 11 && lanternLight.visible === true && lanternEntry.base === 11);
  check('밤 — 등불 유리 emissive 2.4 · 글로우 opacity 0.5', lanternGlass.emissiveIntensity === 2.4 && glowMat.opacity === 0.5);
  check('밤 — 창문 emissive 1.9 / 0.75 / 1.0 복원', winMat.emissiveIntensity === 1.9 && dimMat.emissiveIntensity === 0.75 && darkGlowMat.emissiveIntensity === 1.0);
  check('밤 — emissive 검정이던 창문 재질에 따뜻한 glow 색 적용', darkGlowMat.emissive.getHex() !== 0, darkGlowMat.emissive.getHex());
  check('밤 — alwaysOn 화덕·숯불·빛풀 그대로', fireLight.intensity === 24 && fireEntry.base === 24 && embers.emissiveIntensity === 1.35 && poolMat.opacity === 0.22);
  check('밤 — 달빛 세기 0.62 · 푸른 색 · 반구광 0.62 · 푸른 밤 하늘', near(sun.intensity, 0.62, 1e-9) && sun.color.getHex() === 0xa9c0ea && near(hemi.intensity, 0.62, 1e-9) && hemi.color.getHex() === 0x3d4d78);
  check('밤 — 안개 짙은 남색(0x141b2b · 0.0098)', fog.color.getHex() === 0x141b2b && near(fog.density, 0.0098, 1e-9));
  check('밤 — 하늘 남색 · 글로우 방향 지평선 아래', skyMat.uniforms.uTop.value.getHex() === 0x0a1022 && skyMat.uniforms.uSunDir.value.y < -0.9);
  check('밤 — sun.intensity 0.62 > 0 이라 달빛은 남아 있다', sun.intensity > 0);
  check('밤 — 틴트 재질 어두운 남색(0x2f3a5c)으로 가라앉는다', tintMat.color.getHex() === 0x2f3a5c && st.tint === '#2f3a5c');
  check('밤 getState — isNightEventOpen true · lanterns.on true · windows.on true', st.isNightEventOpen === true && st.lanterns.on === true && st.windows.on === true && st.phaseLabelKo === '밤');

  /* ── 재적용 누적 없음 ── */
  dn.applyToScene(); dn.applyToScene(); dn.applyToScene();
  check('같은 시각 반복 적용 — 값 누적 없음 (밤 11 유지 · 틴트 0x2f3a5c 유지)', lanternLight.intensity === 11 && lanternEntry.base === 11 && winMat.emissiveIntensity === 1.9 && tintMat.color.getHex() === 0x2f3a5c);
  dn.setHour(7.5); dn.applyToScene(); dn.applyToScene();
  check('아침 반복 적용 — 등불 0 · 창문 0 유지, alwaysOn 24 유지, 틴트는 시간대 값', lanternLight.intensity === 0 && winMat.emissiveIntensity === 0 && fireLight.intensity === 24 && tintMat.color.getHex() === sampleHour(7.5).tintHex);

  /* ── advance 로 씬 자동 적용 ── */
  dn.setHour(16.4);
  dn.applyToScene();
  const a0 = lanternLight.intensity;
  const sAdv = dn.advance(30 * 2); // 30게임분 ×2 = 17:04 부근
  check('advance() 가 씬을 함께 갱신 — 노을 등불 점등 시작', a0 === 0 && lanternLight.intensity > 0 && lanternLight.intensity < 11 && sAdv.phase === 'sunset', [a0, lanternLight.intensity, sAdv.clockText]);

  /* ── 선형 Fog 도 near/far 환산 ── */
  const linFog = new THREE.Fog(0x000000, 10, 120);
  const dnF = createDayNightCycle({ hour: 12 });
  dnF.applyToScene({ fog: linFog });
  const farDay = linFog.far, nearDay = linFog.near;
  dnF.setHour(22);
  dnF.applyToScene();
  check('선형 Fog — far/near 환산 + 밤에 더 짙어진다', farDay > linFog.far && near(linFog.near, linFog.far * 0.09, 1e-6) && linFog.color.getHex() === 0x141b2b && near(nearDay, farDay * 0.09, 1e-6), [farDay, linFog.far]);

  /* ── 원시 Material / Mesh 항목도 받는다 ── */
  const rawMat = new THREE.MeshStandardMaterial({ emissive: 0xffb45c, emissiveIntensity: 2.0 });
  const rawMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), rawMat);
  const dnR = createDayNightCycle({ hour: 12 });
  dnR.applyToScene({ lanterns: [rawMat, rawMesh] });
  dnR.setHour(22);
  dnR.applyToScene();
  check('등불 항목으로 Material·Mesh 직접 전달 허용', rawMat.emissiveIntensity === 2.0);
  dnR.setHour(12);
  dnR.applyToScene();
  check('낮 → Material 직접 전달도 0', rawMat.emissiveIntensity === 0);
}

/* ═══════════ I. 고향 마을(headless) 통합 ═══════════ */
section('I. 고향 마을 통합 (headless createHometown3D)');
{
  const town = H3D.createHometown3D({});
  const ctx = town.context;
  const scene = town.getScene();
  let hemi = null, amb = null;
  scene.traverse((o) => { if (o.isHemisphereLight) hemi = o; else if (o.isAmbientLight) amb = o; });
  const lights = ctx.lights || [];
  const fireEntries = lights.filter((L) => (L.flicker || 0) >= 0.15);
  const lanternEntries = lights.filter((L) => (L.flicker || 0) < 0.15);
  check('고향 마을 씬 — sun·hemi·amb·fog·SkyDome 존재', !!ctx.sun && !!hemi && !!amb && !!scene.fog && !!ctx.sky && ctx.sky.name === 'SkyDome');
  check('ctx.lights 분류 — 화덕·모닥불 점광 2개(flicker≥0.15) · 등불 점광 6개 이상', fireEntries.length === 2 && lanternEntries.length >= 6, [fireEntries.length, lanternEntries.length]);
  check('재질 — M.window/windowB/windowC/windowDim · M.lanternGlass · M.emberCoals', !!ctx.M.window && !!ctx.M.windowB && !!ctx.M.windowC && !!ctx.M.windowDim && !!ctx.M.lanternGlass && !!ctx.M.emberCoals);
  const baseWin = ctx.M.window.emissiveIntensity, baseGlass = ctx.M.lanternGlass.emissiveIntensity, baseEmber = ctx.M.emberCoals.emissiveIntensity;
  const campfireEntry = fireEntries.find((L) => L.flicker === 0.2);

  const lanterns = [
    ...lanternEntries.map((L) => ({ light: L.light, flickerEntry: L })),
    { material: ctx.M.lanternGlass },
    ...[...ctx.glowMats.values()].filter((m) => !(m.color && m.color.getHex && m.color.getHex() === 0xff8a3c)).map((m) => ({ material: m, baseOpacity: m.userData.baseOpacity }))
  ];
  const windows = [{ material: ctx.M.window }, { material: ctx.M.windowB }, { material: ctx.M.windowC }, { material: ctx.M.windowDim }];
  const alwaysOnFires = [...fireEntries.map((L) => ({ light: L.light, flickerEntry: L })), { material: ctx.M.emberCoals }];
  const tintMaterials = [];
  if (ctx.farHills) ctx.farHills.traverse((o) => { if (o.isMesh && o.material && typeof o.material.name === 'string' && o.material.name.indexOf('farHill') === 0) tintMaterials.push(o.material); });
  check('원경 구릉 실루엣(FarHills) 3겹 틴트 재질 수집', tintMaterials.length === 3 && tintMaterials.every((m) => m.color.getHex() === 0xffffff));

  const dn = createDayNightCycle({ hour: 12.5 });
  const origBases = lanternEntries.map((L) => L.base);
  dn.applyToScene({ sunLight: ctx.sun, hemiLight: hemi, ambientLight: amb, fog: scene.fog, skyDome: ctx.sky, lanterns, windows, alwaysOnFires, tintMaterials });

  check('낮(12:30) — 벽등·가로등 점광 전부 0 · visible false · flickerEntry.base 0', lanternEntries.every((L) => L.light.intensity === 0 && L.light.visible === false && L.base === 0));
  check('낮(12:30) — 창문 4재질 emissive 0 · 등불 유리 emissive 0', ctx.M.window.emissiveIntensity === 0 && ctx.M.windowB.emissiveIntensity === 0 && ctx.M.windowC.emissiveIntensity === 0 && ctx.M.windowDim.emissiveIntensity === 0 && ctx.M.lanternGlass.emissiveIntensity === 0);
  check('낮(12:30) — alwaysOn 모닥불·화덕 점광 base·intensity 원값 유지 (24 · 20)', campfireEntry && campfireEntry.base === 24 && campfireEntry.light.intensity === 24 && fireEntries.every((L) => L.base === L.light.intensity) && ctx.M.emberCoals.emissiveIntensity === baseEmber, fireEntries.map((L) => [L.base, L.light.intensity]));
  check('낮(12:30) — 태양·반구광·안개·하늘 반영', near(ctx.sun.intensity, 3.9, 0.1) && ctx.sky.material.uniforms.uTop.value.getHex() === 0x4582d2 && scene.fog.color.getHex() === 0xd2e3f0);

  dn.setHour(22);
  dn.applyToScene();
  check('밤(22:00) — 벽등·가로등 점광 원값 복원 · visible true · flickerEntry.base 원값 복원', lanternEntries.every((L) => L.light.intensity === L.base && L.light.visible === true && L.base > 0));
  check('밤(22:00) — 창문 4재질 emissive 복원(1.9 · 1.8 · 1.75 · 0.75) · 등불 유리 2.4', near(ctx.M.window.emissiveIntensity, baseWin, 1e-9) && near(ctx.M.windowB.emissiveIntensity, 1.8, 1e-9) && near(ctx.M.windowC.emissiveIntensity, 1.75, 1e-9) && near(ctx.M.windowDim.emissiveIntensity, 0.75, 1e-9) && near(ctx.M.lanternGlass.emissiveIntensity, baseGlass, 1e-9), [ctx.M.window.emissiveIntensity, ctx.M.windowB.emissiveIntensity, ctx.M.windowC.emissiveIntensity]);
  check('밤(22:00) — alwaysOn 화덕·모닥불 여전히 원값', campfireEntry.base === 24 && ctx.M.emberCoals.emissiveIntensity === baseEmber);
  check('밤(22:00) — 달빛·남색 하늘·짙은 안개 반영 · 원경 구릉도 밤 남색(0x2f3a5c)', near(ctx.sun.intensity, 0.62, 1e-9) && ctx.sky.material.uniforms.uTop.value.getHex() === 0x0a1022 && scene.fog.color.getHex() === 0x141b2b && tintMaterials.every((m) => m.color.getHex() === 0x2f3a5c));
  dn.setHour(12.5); dn.applyToScene();
  check('다시 낮(12:30) — 원경 구릉 틴트 흰색 복원(누적 없음)', tintMaterials.every((m) => m.color.getHex() === 0xffffff));

  dn.setHour(18);
  dn.applyToScene();
  const f18 = getLanternIntensity(18);
  check('노을(18:00) — 등불 점광 원값×0.421(등록 순서대로) · 창문 1.9×0.421 · 화덕은 24 그대로', lanternEntries.every((L, i) => near(L.base, origBases[i] * f18, 1e-9) && near(L.light.intensity, origBases[i] * f18, 1e-9)) && near(ctx.M.window.emissiveIntensity, 1.9 * f18, 1e-9) && campfireEntry.base === 24, lanternEntries.map((L, i) => +(L.base / origBases[i]).toFixed(3)));
  check('노을(18:00) — getState() displayBadge "노을 18:00" · isNightEventOpen false', dn.getState().displayBadge === '노을 18:00' && dn.getState().isNightEventOpen === false);
  town.dispose();
}

/* ═══════════ J. 소스 위생 ═══════════ */
section('J. 소스 위생');
{
  const noComments = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const forbidden = ['Effect' + 'Composer', 'Unreal' + 'BloomPass', 'Half' + 'Float', 'Math' + '.random', 'WebGLRenderTarget', 'PMREM'];
  check('금지 토큰 0 — 포스트프로세싱·블룸·고정밀 HDR·랜덤 없음', forbidden.every((t) => !noComments.includes(t)), forbidden.filter((t) => noComments.includes(t)));
  check('의존성 0 — 정적 import 없음(Three.js 객체는 duck-typing)', !/^\s*import\s/m.test(noComments), (noComments.match(/^\s*import\s.*$/m) || [])[0]);
  check('금지 파일 미참조 — act1.html · index.html · act1_combat.js · viewer-apose.html', !/\b(act1\.html|index\.html|act1_combat\.js|viewer-apose\.html|manifest\.json)\b/.test(noComments));
  check('파일 실존 · 크기(실코드 15KB+)', existsSync(resolve(ROOT, 'src/act1/act1_daynight_cycle.js')) && statSync(resolve(ROOT, 'src/act1/act1_daynight_cycle.js')).size > 15 * 1024, statSync(resolve(ROOT, 'src/act1/act1_daynight_cycle.js')).size);
  check('모듈 헤더 — 사용법 · 좌표계 · 미리보기 안내', SRC.slice(0, 4500).includes('createDayNightCycle') && SRC.slice(0, 4500).includes('applyToScene') && SRC.slice(0, 4500).includes('daynight-preview.html'));
}

/* ═══════════ K. 미리보기 HTML 계약 ═══════════ */
section('K. 미리보기 HTML 계약');
{
  check('daynight-preview.html 존재 · 밤낮 모듈 import', existsSync(resolve(ROOT, 'daynight-preview.html')) && HTML.includes("from './src/act1/act1_daynight_cycle.js'"));
  check('importmap — three / three/addons 로컬 벤더 경로', HTML.includes('type="importmap"') && HTML.includes('"./vendor/three/three.module.min.js"') && HTML.includes('"./vendor/three/addons/"'));
  check('고향 마을 3D 재사용 — createHometown3D import · manualLoop', HTML.includes("from './src/act1/act1_hometown_darkengine.js'") && HTML.includes('createHometown3D(') && HTML.includes('manualLoop: true'));
  check('4시간대 버튼 — data-phase morning/day/sunset/night + 한글 라벨', ['morning', 'day', 'sunset', 'night'].every((p) => HTML.includes(`data-phase="${p}"`)) && HTML.includes('아침') && HTML.includes('낮') && HTML.includes('노을') && HTML.includes('밤'));
  check('연속 시각 슬라이더 — hourSlider (min 0 · max 24 · step)', HTML.includes('id="hourSlider"') && HTML.includes('type="range"') && HTML.includes('min="0"') && HTML.includes('max="24"') && HTML.includes('step="0.05"'));
  check('슬라이더 input → setHourSafe · 시간대 버튼 → setPhaseSafe', HTML.includes("hourSlider.addEventListener('input'") && HTML.includes('setHourSafe(Number(hourSlider.value))') && HTML.includes('setPhaseSafe(b.dataset.phase)') && HTML.includes('window.__DNsetHour') && HTML.includes('window.__DNsetPhase'));
  check('자동 흐름 — daynight.advance(dt) · playBtn · Speed 옵션(dayLengthSeconds)', HTML.includes('daynight.advance(dt)') && HTML.includes('id="playBtn"') && HTML.includes('dayLengthSeconds:'));
  check('우상단 앤틱골드 시계 뱃지 — clockBadge · 해/달 아이콘 · 시간대 · HH:MM', HTML.includes('id="clockBadge"') && HTML.includes('id="clockIcon"') && HTML.includes('id="clockPhase"') && HTML.includes('id="clockTime"'));
  check('시계 뱃지 서식 — 앤틱골드 그라데이션 · 등폭 숫자 · 우상단 배치', HTML.includes('#clockBadge') && HTML.includes('linear-gradient(180deg, #fff0c4') && HTML.includes('font-variant-numeric: tabular-nums') && HTML.includes('justify-content: space-between'));
  check('시계 뱃지가 formatHud 와 동기화 — clockText/phaseLabelKo/displayBadge', HTML.includes('clockTime.textContent = hud.clockText') && HTML.includes('clockPhase.textContent = hud.phaseLabelKo') && HTML.includes('clockIcon.textContent = def.icon') && HTML.includes('formatHud('));
  check('씬 바인딩 — collectBindings: sun/hemi/amb/fog/skyDome + 등불(flickerEntry·lanternGlass·글로우) + 창문 + alwaysOn 화덕 + 원경 구릉 틴트', HTML.includes('function collectBindings()') && HTML.includes('ctx.sun') && HTML.includes('ctx.glowMats') && HTML.includes('M.emberCoals') && HTML.includes('M.lanternGlass') && HTML.includes('M.window') && HTML.includes('flickerEntry: L') && HTML.includes('ctx.campfire') && HTML.includes('ctx.farHills') && HTML.includes('tintMaterials'));
  check('applyToScene 호출 — 바인딩 적용 + 매 프레임 적용', HTML.includes('daynight.applyToScene(collectBindings())') && HTML.includes('daynight.applyToScene()'));
  check('QA 프로브 — window.__DAYNIGHT__ · __DNstep · __H3D 없음(독립) · 에러 수집', HTML.includes('window.__DAYNIGHT__ = probe') && HTML.includes('window.__DNstep') && HTML.includes("addEventListener('error'") && HTML.includes("addEventListener('unhandledrejection'"));
  check('쿼리 파라미터 — ?hour= · ?phase= · ?preset= · ?quality=low · ?glb=0 · ?trees=0 · ?manual=1 · ?auto=1', ["params.get('hour')", "params.get('phase')", "params.get('preset')", "params.get('quality')", "params.get('glb')", "params.get('trees')", "params.get('manual')", "params.get('auto')"].every((s) => HTML.includes(s)));
  check('모바일 safe-area + 가로 컴팩트 미디어쿼리 + reduced-motion', HTML.includes('viewport-fit=cover') && HTML.includes('env(safe-area-inset-top') && HTML.includes('@media (max-height: 540px)') && HTML.includes('prefers-reduced-motion'));
  check('미리보기 부팅 오버레이 · 토스트 · 힌트 · 포인터 궤도/핀치/휠 · 키보드', HTML.includes('id="boot"') && HTML.includes('id="toast"') && HTML.includes('id="hint"') && HTML.includes("stage.addEventListener('pointerdown'") && HTML.includes('town.orbit(dx, dy)') && HTML.includes("'wheel'") && HTML.includes("ev.key === '1'") && HTML.includes("ev.key === 'q'"));
  check('미리보기 Math.random 0 · 결정적 별(별은 선택 장식)', !/Math\.random\s*\(/.test(HTML));
}

/* ═══════════ 결과 ═══════════ */
console.log('\n════════════════════════════════════');
console.log(`act1_daynight_cycle QA: ${pass} PASS / ${fail} FAIL (total ${pass + fail})`);
if (fail > 0) { console.log('실패 목록:'); failures.forEach((f) => console.log(' - ' + f)); }
process.exit(fail > 0 ? 1 : 0);
