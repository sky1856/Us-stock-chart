// act1_daynight_cycle.js — 《다크 솔트: 꺼져가는 등불의 순례》 1막 고향 마을 다크엔진 「밤낮 사이클 & 등불 자동 점등」 모듈 (0원 · 초경량 · ES 모듈)
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 확정 규칙(2026-12-25):
//     "밤낮 만들었지" → "낮엔 등불 꺼지나" → "ㅇㅋ"  (+ "그럼 게임시간도 나와야겠네")
//   1) 4시간대 부드러운 전환 (연속 시각 0..24h 보간):
//        morning(아침 06:00~10:00) · day(낮 10:00~16:30) · sunset(노을 16:30~19:30) · night(밤 19:30~06:00)
//   2) 등불 자동 점등/소등:
//        morning/day  → 길가·집 앞 등불 & 창문 불빛 OFF (intensity 0 · emissive 0)
//        sunset       → 은은하게 점등 시작 (0 → 0.65), 마지막 30분(19:00~19:30)에 밤 1.0 으로 이어짐
//        night        → 등불 & 창문 불빛 환하게 ON (1.0) + isNightEventOpen === true ('밤의 전령' · '모닥불 뒷소문' 해금)
//        alwaysOn:true → 대장간 화덕 · 광장 모닥불 · 실내 벽난로는 24시간 활활 (낮에도 1.0 유지)
//   3) 0원 다크엔진(iOS 안전): 포스트프로세싱/블룸/고정밀 HDR 렌더타깃을 쓰지 않는다.
//      태양광(DirectionalLight) · 반구광(HemisphereLight) · 안개(FogExp2) · 하늘 그라데이션 색온도만 보간한다.
//   4) 공개 API (본편 act1.html 에 다음 PR에서 1줄로 붙인다):
//        const daynight = createDayNightCycle({ hour: 16.8 });
//        daynight.applyToScene({ sunLight, hemiLight, fog, skyDome, lanterns, windows, alwaysOnFires });
//        daynight.setHour(22); daynight.advance(dt); daynight.setPhase('night'); daynight.getState();
//        getState() → { clockText:'22:00', phaseLabelKo:'밤', displayBadge:'밤 22:00', isNightEventOpen:true, ... }
//   5) 미리보기: medieval-guild/daynight-preview.html · QA: medieval-guild/qa/test_daynight_cycle.js
// ─────────────────────────────────────────────────────────────────────────────
// · 허용 항목(applyToScene):
//     sunLight      DirectionalLight (color · intensity · position=target+dir*dist)
//     hemiLight     HemisphereLight (color=하늘색 · groundColor=땅색 · intensity)
//     ambientLight  AmbientLight (선택)
//     fog           FogExp2 (color · density) 또는 선형 Fog (near/far 자동 환산)
//     skyDome       ShaderMaterial(uniforms uTop/uMid/uHorizon/uGround/uSunDir) 메시 또는 { uniforms }
//     tintMaterials (선택) 배열 — 원경 구름·지평선 실루엣처럼 안개·조명을 받지 않는 MeshBasicMaterial. 색을 시간대 틴트로 곱한다(밤에 밝은 지평선이 남지 않게)
//     lanterns      배열 — PointLight / Material(발광 또는 opacity) / { light, material, flickerEntry, base, baseEmissive, baseOpacity, keepVisible }
//     windows       배열 — Material(emissiveIntensity) / { material, baseEmissive }
//     alwaysOnFires 배열 — 같은 형식. factor 는 항상 1.0 (24시간 유지, 절대 꺼지지 않음)
//   · flickerEntry: 고향 마을 모듈 ctx.lights 레코드({ light, base, speed, phase, flicker })처럼 매 프레임
//     light.intensity = base * flicker 로 덮어쓰는 구조라면, 레코드의 base 를 배율만큼 함께 낮춰야
//     밤낮 배율이 깜빡임과 충돌하지 않는다. base 원값은 내부 WeakMap 에 보존한다.
//   · 좌표계: 1유닛=1m · +X 동 · +Z 남 (act1_hometown_darkengine.js 와 동일). 16:30 노을 키프레임의
//     태양 방향은 고향 마을 기존 골든아워 값(direction (0.50,0.35,0.66))과 일치한다.
//   · Math.random 금지(순수 함수·고정 키프레임) · 의존성 0(Three.js 객체는 duck-typing 으로만 다룬다) → Node 헤드리스에서도 그대로 동작.
// ─────────────────────────────────────────────────────────────────────────────
export const MODULE_ID = 'act1_daynight_cycle';
export const MODULE_VERSION = '1.0.0';
export const DAY_HOURS = 24;
export const DEFAULT_HOUR = 12.0;
/** 실제 1440초(=24분)에 게임 하루 24시간이 흐른다 — 1실제분 = 1게임시간. options.dayLengthSeconds 로 조절. */
export const DEFAULT_DAY_LENGTH_SECONDS = 1440;
/** 노을 시간대 등불이 은은하게 차오르는 상한 (밤에 1.0). */
export const SUNSET_LANTERN_PEAK = 0.65;
export const ALWAYS_ON = 1.0;

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep01(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

/* ═══════════════════════════════════════════════════════════════════════════
   단일 기준표 — 4시간대 창(window) · 앵커 시각 · 라벨 · 해금 이벤트
   ═══════════════════════════════════════════════════════════════════════════ */
export const PHASE_WINDOWS = Object.freeze({
  morning: Object.freeze({ start: 6.0, end: 10.0, wraps: false }),
  day: Object.freeze({ start: 10.0, end: 16.5, wraps: false }),
  sunset: Object.freeze({ start: 16.5, end: 19.5, wraps: false }),
  night: Object.freeze({ start: 19.5, end: 6.0, wraps: true })
});

export const PHASE_ORDER = Object.freeze(['morning', 'day', 'sunset', 'night']);

export const PHASES = Object.freeze({
  morning: Object.freeze({ id: 'morning', labelKo: '아침', icon: '🌅', start: 6.0, end: 10.0, anchor: 7.5, lanternRule: 'OFF (0)' }),
  day: Object.freeze({ id: 'day', labelKo: '낮', icon: '☀️', start: 10.0, end: 16.5, anchor: 12.5, lanternRule: 'OFF (0)' }),
  sunset: Object.freeze({ id: 'sunset', labelKo: '노을', icon: '🌇', start: 16.5, end: 19.5, anchor: 18.0, lanternRule: '은은하게 ON (0 → 0.65)' }),
  night: Object.freeze({ id: 'night', labelKo: '밤', icon: '🌙', start: 19.5, end: 6.0, anchor: 22.0, lanternRule: 'ON (1.0)' })
});

/** 밤 시간대(isNightEventOpen === true)에 열리는 밤 이벤트 신호 — 후속 PR 해금 훅. */
export const NIGHT_EVENTS = Object.freeze(['밤의 전령', '모닥불 뒷소문']);

/* ═══════════════════════════════════════════════════════════════════════════
   시각 정규화 · 시간대 판정 · 등불 곡선 (순수 함수)
   ═══════════════════════════════════════════════════════════════════════════ */

/** 시각을 [0, 24) 로 정규화. NaN·Infinity·숫자 아님 → 0 (안전). 범위 밖은 시계처럼 감싼다(-1→23, 25→1, 48→0). */
export function normalizeHour(hour) {
  if (typeof hour === 'string' && hour.trim() === '') return 0;
  const n = Number(hour);
  if (!Number.isFinite(n)) return 0;
  let h = n % DAY_HOURS;
  if (h < 0) h += DAY_HOURS;
  if (h >= DAY_HOURS) h -= DAY_HOURS;
  return h;
}

/** 4시간대 판정 — morning [06:00,10:00) · day [10:00,16:30) · sunset [16:30,19:30) · night [19:30,06:00) */
export function getPhaseForHour(hour) {
  const h = normalizeHour(hour);
  if (h >= 6.0 && h < 10.0) return 'morning';
  if (h >= 10.0 && h < 16.5) return 'day';
  if (h >= 16.5 && h < 19.5) return 'sunset';
  return 'night';
}

/** 등불·창문 공통 점등 곡선 (0..1).
 *  · morning/day [06:00,16:30] = 0 (완전 소등)
 *  · sunset  (16:30,19:00]     = 0 → 0.65 (은은하게, smoothstep)
 *  · sunset  (19:00,19:30)     = 0.65 → 1.0 (밤으로 이어지는 마지막 30분, 연속 보간)
 *  · night   [19:30,05:00]     = 1.0 (환하게)
 *  · 새벽    [05:00,06:00)     = 1.0 → 0 (해 뜨기 직전 1시간 부드럽게 소등) */
export function getLanternIntensity(hour) {
  const h = normalizeHour(hour);
  if (h >= 6.0 && h <= 16.5) return 0;
  if (h > 16.5 && h <= 19.0) return SUNSET_LANTERN_PEAK * smoothstep01((h - 16.5) / 2.5);
  if (h > 19.0 && h < 19.5) return lerp(SUNSET_LANTERN_PEAK, 1.0, smoothstep01((h - 19.0) / 0.5));
  if (h >= 19.5 || h <= 5.0) return 1.0;
  return 1.0 - smoothstep01((h - 5.0) / 1.0);
}

/** 창문 불빛(emissive) 배율 — 등불과 같은 곡선을 쓴다(낮 0 · 노을 ≤0.65 · 밤 1.0). */
export function getWindowIntensity(hour) { return getLanternIntensity(hour); }

/* ═══════════════════════════════════════════════════════════════════════════
   색온도 키프레임 — 하늘 그라데이션 4색 · 태양 · 반구광 · 안개 · 앰비언트
   sun: [색, 세기, 방위각(rad), 고도(rad), 하늘 글로우 세기(0..1)]
   (16.5h 태양 방향 = 고향 마을 기존 골든아워 direction(0.50,0.35,0.66) 과 일치)
   ═══════════════════════════════════════════════════════════════════════════ */
function K(h, v) {
  return Object.freeze({
    h,
    sunHex: v.sun[0], sunIntensity: v.sun[1], sunAz: v.sun[2], sunEl: v.sun[3], sunGlow: v.sun[4],
    hemiSkyHex: v.hemi[0], hemiGroundHex: v.hemi[1], hemiIntensity: v.hemi[2],
    fogHex: v.fog[0], fogDensity: v.fog[1],
    skyTopHex: v.sky[0], skyMidHex: v.sky[1], skyHorizonHex: v.sky[2], skyGroundHex: v.sky[3],
    ambHex: v.amb[0], ambIntensity: v.amb[1],
    tintHex: v.tint
  });
}

const TINT_DAY = 0xffffff;
const TINT_NIGHT = 0x2f3a5c;
const TINT_DUSK = 0x51496a;

const NIGHT_PROFILE = {
  sun: [0xa9c0ea, 0.62, 0.90, 0.88, 0.0],
  hemi: [0x3d4d78, 0x1a1820, 0.62],
  fog: [0x141b2b, 0.0098],
  sky: [0x0a1022, 0x172038, 0x27304a, 0x11151f],
  amb: [0x2a3350, 0.42],
  tint: TINT_NIGHT
};

export const KEYFRAMES = Object.freeze([
  //  0:00 한밤중 — 달빛 푸른 하늘, 촛불·등롱만 따뜻하다
  K(0.0, NIGHT_PROFILE),
  //  4:30 동트기 전 — 지평선에 옅은 자줏빛
  K(4.5, {
    sun: [0xb9a6c6, 0.55, 1.15, 0.30, 0.10],
    hemi: [0x44527e, 0x221f28, 0.68],
    fog: [0x252a40, 0.0092],
    sky: [0x141d38, 0x2b3354, 0x55475e, 0x24222e],
    amb: [0x33395a, 0.45],
    tint: 0x4a4660
  }),
  //  6:00 아침 — 동쪽 해가 막 떠오른 분홍빛
  K(6.0, {
    sun: [0xffc890, 1.90, 1.40, 0.20, 0.80],
    hemi: [0xbcd2f0, 0x8a6e50, 1.05],
    fog: [0xf0cdaa, 0.0074],
    sky: [0x5b86c4, 0xd9b39a, 0xffd6a4, 0xd8b28c],
    amb: [0x6b5d55, 0.50],
    tint: 0xe6c2b0
  }),
  //  8:00 아침 — 부드러운 햇살
  K(8.0, {
    sun: [0xffe4bc, 2.90, 1.12, 0.60, 1.0],
    hemi: [0xc4dbf6, 0x93744f, 1.22],
    fog: [0xe8d6bd, 0.0060],
    sky: [0x5e93d4, 0xa9c6e4, 0xf3e2c2, 0xcfc2a8],
    amb: [0x6c5d52, 0.54],
    tint: 0xf4ece2
  }),
  // 10:00 낮 — 맑은 하늘
  K(10.0, {
    sun: [0xfff3dc, 3.50, 0.82, 0.95, 1.0],
    hemi: [0xd0e4fa, 0x927a54, 1.32],
    fog: [0xd9e4ea, 0.0048],
    sky: [0x4e88d4, 0x8fbfe8, 0xd6e9f7, 0xc6d0c4],
    amb: [0x6f6257, 0.56],
    tint: TINT_DAY
  }),
  // 12:30 한낮 — 가장 밝고 짧은 그림자
  K(12.5, {
    sun: [0xfffaf0, 3.90, 0.60, 1.18, 1.0],
    hemi: [0xd6e8fc, 0x947c56, 1.36],
    fog: [0xd2e3f0, 0.0042],
    sky: [0x4582d2, 0x86b8e8, 0xcfe6f8, 0xc2cfc6],
    amb: [0x70655b, 0.58],
    tint: TINT_DAY
  }),
  // 16:30 노을 시작 — 고향 마을 기존 골든아워(태양 direction (0.50,0.35,0.66) 정규화와 정확히 일치)
  K(16.5, {
    sun: [0xffc07a, 3.50, 0.648332, 0.399921, 1.0],
    hemi: [0xbdd4f2, 0x8f6f4c, 1.28],
    fog: [0xf2bb88, 0.0066],
    sky: [0x6a92c8, 0xf6bc90, 0xffdfae, 0xeab98c],
    amb: [0x6a5648, 0.58],
    tint: TINT_DAY
  }),
  // 18:00 노을 절정 — 주황·자주 물든 하늘, 등불이 은은하게 켜지는 시각
  K(18.0, {
    sun: [0xff9a58, 2.35, 0.85, 0.17, 0.90],
    hemi: [0x9a92b4, 0x6f523c, 0.98],
    fog: [0xe39a66, 0.0080],
    sky: [0x4b5e96, 0xd9825e, 0xffb26e, 0xc98a62],
    amb: [0x5c4a42, 0.54],
    tint: 0xe8b898
  }),
  // 19:30 땅거미 — 해가 지고 밤 시간대 시작(등불 1.0)
  K(19.5, {
    sun: [0x8d7fc0, 0.72, 0.95, 0.04, 0.15],
    hemi: [0x4e5a8a, 0x2c2530, 0.72],
    fog: [0x2b3048, 0.0092],
    sky: [0x1a2348, 0x2c3358, 0x4e3f5a, 0x1e1c28],
    amb: [0x3a3f5e, 0.46],
    tint: TINT_DUSK
  }),
  // 21:30 완전한 밤 (달이 두 시간에 걸쳐 천천히 떠오른다)
  K(21.5, NIGHT_PROFILE),
  K(24.0, NIGHT_PROFILE)
]);

/* ═══════════════════════════════════════════════════════════════════════════
   색 보간 유틸 (0xRRGGBB 정수 · THREE.Color 할당 없음)
   ═══════════════════════════════════════════════════════════════════════════ */
export function lerpHex(a, b, t) {
  const k = clamp(t, 0, 1);
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const bl = Math.round(ab + (bb - ab) * k);
  return ((r & 255) << 16) | ((g & 255) << 8) | (bl & 255);
}

export function hexToCss(hex) {
  return '#' + (hex & 0xffffff).toString(16).padStart(6, '0');
}

/** 색 곱하기 — MeshBasicMaterial(color=흰색)에 시간대 틴트를 곱한다 */
export function mulHex(a, b) {
  const r = Math.round(((a >> 16) & 255) * ((b >> 16) & 255) / 255);
  const g = Math.round(((a >> 8) & 255) * ((b >> 8) & 255) / 255);
  const bl = Math.round((a & 255) * (b & 255) / 255);
  return ((r & 255) << 16) | ((g & 255) << 8) | (bl & 255);
}

function frameAt(hour) {
  const h = normalizeHour(hour);
  const ks = KEYFRAMES;
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i], b = ks[i + 1];
    if (h >= a.h && h <= b.h) {
      const span = b.h - a.h;
      const t = span > 0 ? (h - a.h) / span : 0;
      return { a, b, t };
    }
  }
  return { a: ks[ks.length - 1], b: ks[ks.length - 1], t: 0 };
}

/* ═══════════════════════════════════════════════════════════════════════════
   sampleHour(hour) — 그 시각의 완전한 프로필(하늘·태양·반구광·안개·등불 배율)
   ═══════════════════════════════════════════════════════════════════════════ */
export function sampleHour(hour) {
  const h = normalizeHour(hour);
  const { a, b, t } = frameAt(h);
  const phase = getPhaseForHour(h);
  const def = PHASES[phase];
  const lantern = getLanternIntensity(h);

  // 태양 방향 벡터 — 방위각(az)·고도(el) 보간
  const az = lerp(a.sunAz, b.sunAz, t);
  const el = lerp(a.sunEl, b.sunEl, t);
  const ce = Math.cos(el), se = Math.sin(el);
  const dirX = ce * Math.sin(az), dirY = se, dirZ = ce * Math.cos(az);
  const glow = clamp(lerp(a.sunGlow, b.sunGlow, t), 0, 1);
  // 하늘 셰이더용 글로우 방향 — 밤(glow→0)에는 지평선 아래로 돌려 따뜻한 태양 글로우를 끈다
  let gx = dirX * glow, gy = dirY * glow + (1 - glow) * -1, gz = dirZ * glow;
  const gl = Math.hypot(gx, gy, gz) || 1;
  gx /= gl; gy /= gl; gz /= gl;

  const sunHex = lerpHex(a.sunHex, b.sunHex, t);
  const hemiSkyHex = lerpHex(a.hemiSkyHex, b.hemiSkyHex, t);
  const hemiGroundHex = lerpHex(a.hemiGroundHex, b.hemiGroundHex, t);
  const fogHex = lerpHex(a.fogHex, b.fogHex, t);
  const topHex = lerpHex(a.skyTopHex, b.skyTopHex, t);
  const midHex = lerpHex(a.skyMidHex, b.skyMidHex, t);
  const horizonHex = lerpHex(a.skyHorizonHex, b.skyHorizonHex, t);
  const groundHex = lerpHex(a.skyGroundHex, b.skyGroundHex, t);
  const ambHex = lerpHex(a.ambHex, b.ambHex, t);
  const tintHex = lerpHex(a.tintHex, b.tintHex, t);

  return {
    hour: h,
    phase,
    phaseLabelKo: def.labelKo,
    phaseIcon: def.icon,
    isNightEventOpen: phase === 'night',
    lanternIntensity: lantern,
    windowIntensity: lantern,
    alwaysOnFireIntensity: ALWAYS_ON,
    sun: {
      hex: sunHex, css: hexToCss(sunHex),
      intensity: lerp(a.sunIntensity, b.sunIntensity, t),
      az, el, glow,
      dirX, dirY, dirZ,
      glowDirX: gx, glowDirY: gy, glowDirZ: gz
    },
    hemi: {
      skyHex: hemiSkyHex, skyCss: hexToCss(hemiSkyHex),
      groundHex: hemiGroundHex, groundCss: hexToCss(hemiGroundHex),
      intensity: lerp(a.hemiIntensity, b.hemiIntensity, t)
    },
    fog: { hex: fogHex, css: hexToCss(fogHex), density: lerp(a.fogDensity, b.fogDensity, t) },
    sky: {
      topHex, topCss: hexToCss(topHex),
      midHex, midCss: hexToCss(midHex),
      horizonHex, horizonCss: hexToCss(horizonHex),
      groundHex, groundCss: hexToCss(groundHex)
    },
    ambient: { hex: ambHex, css: hexToCss(ambHex), intensity: lerp(a.ambIntensity, b.ambIntensity, t) },
    tintHex, tintCss: hexToCss(tintHex)
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   HUD 포맷터 — 게임 시간(clockText) · 시간대 한글 · 미니맵 모서리 뱃지
   ═══════════════════════════════════════════════════════════════════════════ */

/** "HH:MM" — 예: 17.6667 → "17:40", 6.25 → "06:15", 0 → "00:00" */
export function formatClock(hour) {
  const h = normalizeHour(hour);
  let mins = Math.round(h * 60) % (DAY_HOURS * 60);
  if (mins < 0) mins += DAY_HOURS * 60;
  const hh = Math.floor(mins / 60), mm = mins % 60;
  return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
}

/** HUD 표시용 묶음 — { clockText, phaseLabelKo, phaseIcon, displayBadge, isNightEventOpen, phase, hour } */
export function formatHud(hour) {
  const h = normalizeHour(hour);
  const phase = getPhaseForHour(h);
  const def = PHASES[phase];
  const clockText = formatClock(h);
  return {
    hour: h,
    phase,
    phaseLabelKo: def.labelKo,
    phaseIcon: def.icon,
    clockText,
    displayBadge: def.labelKo + ' ' + clockText,
    isNightEventOpen: phase === 'night'
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   createDayNightCycle(options) — 상태 머신 + 씬 적용기
   ═══════════════════════════════════════════════════════════════════════════ */
function finitePos(v, d) { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; }
function finiteNum(v, d) { const n = Number(v); return Number.isFinite(n) ? n : d; }

function normalizeAnchor(a) {
  if (!a) return null;
  if (Array.isArray(a) && a.length >= 3) {
    const x = Number(a[0]), y = Number(a[1]), z = Number(a[2]);
    return (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) ? { x, y, z } : null;
  }
  if (typeof a === 'object' && 'x' in a) {
    const x = Number(a.x), y = Number(a.y), z = Number(a.z);
    return (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) ? { x, y, z } : null;
  }
  return null;
}

export function createDayNightCycle(options = {}) {
  const opt = {
    dayLengthSeconds: finitePos(options.dayLengthSeconds, DEFAULT_DAY_LENGTH_SECONDS),
    sunScale: finitePos(options.sunScale, 1),
    hemiScale: finitePos(options.hemiScale, 1),
    ambientScale: finitePos(options.ambientScale, 1),
    fogDensityScale: finitePos(options.fogDensityScale, 1),
    sunDistance: finitePos(options.sunDistance, 72),
    sunAnchor: normalizeAnchor(options.sunAnchor)
  };

  let hour = normalizeHour(options.hour === undefined ? DEFAULT_HOUR : options.hour);
  let elapsed = 0;
  let profile = sampleHour(hour);

  const bindings = {
    sunLight: null, hemiLight: null, ambientLight: null, fog: null, skyDome: null,
    lanterns: [], windows: [], alwaysOnFires: [], tintMaterials: []
  };
  // 원래 값 보존용 캐시 (재적용해도 누적되지 않는다)
  const baseCache = new WeakMap();

  function cachedBase(obj, key, getter) {
    if (!obj || (typeof obj !== 'object' && typeof obj !== 'function')) return getter();
    let m = baseCache.get(obj);
    if (!m) { m = new Map(); baseCache.set(obj, m); }
    if (!m.has(key)) m.set(key, getter());
    return m.get(key);
  }

  function normalizeEntry(item) {
    if (!item || typeof item !== 'object') return null;
    if (item.isLight) return item;
    if (item.isMaterial) return item;
    if (item.light || item.material || item.flickerEntry) return item;
    if ((item.isMesh || item.isSprite || item.isPoints) && item.material) return { material: item.material };
    return null;
  }

  /** 등불/화덕 항목 하나에 배율 적용. forceOn=true 면 항상 1.0 (alwaysOn). */
  function applyEntry(item, factor, forceOn) {
    const e = normalizeEntry(item);
    if (!e) return;
    const f = forceOn ? ALWAYS_ON : clamp(Number(factor) || 0, 0, 1);

    // ── 빛(PointLight 등)
    const light = e.isLight ? e : (e.light || (e.flickerEntry && e.flickerEntry.light) || null);
    if (light) {
      const baseIntensity = (e.base !== undefined && Number.isFinite(Number(e.base)))
        ? Number(e.base)
        : cachedBase(light, 'intensity', () => finiteNum(light.intensity, 1));
      if (typeof light.intensity === 'number') light.intensity = baseIntensity * f;
      if ('visible' in light && e.keepVisible !== true) light.visible = forceOn ? true : f > 0.0005;
      const fe = e.flickerEntry || null;
      if (fe && typeof fe === 'object' && Number.isFinite(Number(fe.base))) {
        const fb = cachedBase(fe, 'base', () => Number(fe.base));
        fe.base = fb * f;
      }
    }

    // ── 재질(발광 또는 opacity)
    const mat = e.isMaterial ? e : (e.material || null);
    if (mat) {
      const emissive = mat.emissive;
      if (emissive && typeof mat.emissiveIntensity === 'number') {
        const baseE = (e.baseEmissive !== undefined && Number.isFinite(Number(e.baseEmissive)))
          ? Number(e.baseEmissive)
          : cachedBase(mat, 'emissiveIntensity', () => finiteNum(mat.emissiveIntensity, 1));
        mat.emissiveIntensity = baseE * f;
        if (f > 0.001 && typeof emissive.getHex === 'function' && emissive.getHex() === 0 && typeof emissive.setHex === 'function') {
          emissive.setHex((mat.userData && mat.userData.glow) || 0xffb45c);
        }
        if (f === 0 && mat.userData && mat.userData.dayNightEmissiveReset === true && typeof emissive.setHex === 'function') {
          emissive.setHex(0x000000);
        }
      } else if (typeof mat.opacity === 'number') {
        const baseO = (e.baseOpacity !== undefined && Number.isFinite(Number(e.baseOpacity)))
          ? Number(e.baseOpacity)
          : cachedBase(mat, 'opacity', () => finiteNum(mat.userData && mat.userData.baseOpacity, finiteNum(mat.opacity, 1)));
        mat.opacity = baseO * f;
      }
    }
  }

  function setUniform(uniform, hex) {
    if (!uniform) return;
    const v = uniform.value;
    if (v && typeof v.setHex === 'function') v.setHex(hex);
    else if (Array.isArray(v) && v.length >= 3) {
      v[0] = ((hex >> 16) & 255) / 255; v[1] = ((hex >> 8) & 255) / 255; v[2] = (hex & 255) / 255;
    } else if (typeof uniform === 'object') uniform.value = hex;
  }

  function applyCurrent() {
    const p = profile;

    // 1) 태양광 — 색 · 세기 · 방향(현재 방향은 프리셋 근거: 마을 중심 초점 + dir*거리)
    const sun = bindings.sunLight;
    if (sun) {
      if (sun.color && typeof sun.color.setHex === 'function') sun.color.setHex(p.sun.hex);
      if (typeof sun.intensity === 'number') sun.intensity = p.sun.intensity * opt.sunScale;
      if (sun.position && typeof sun.position.set === 'function') {
        let ax = 0, ay = 0, az = 0;
        if (opt.sunAnchor) { ax = opt.sunAnchor.x; ay = opt.sunAnchor.y; az = opt.sunAnchor.z; }
        else if (sun.target && sun.target.position) { ax = sun.target.position.x; ay = sun.target.position.y; az = sun.target.position.z; }
        const d = opt.sunDistance;
        sun.position.set(ax + p.sun.dirX * d, ay + p.sun.dirY * d, az + p.sun.dirZ * d);
      }
    }

    // 2) 반구광 — 하늘색 · 땅색 · 세기
    const hemi = bindings.hemiLight;
    if (hemi) {
      if (hemi.color && typeof hemi.color.setHex === 'function') hemi.color.setHex(p.hemi.skyHex);
      if (hemi.groundColor && typeof hemi.groundColor.setHex === 'function') hemi.groundColor.setHex(p.hemi.groundHex);
      if (typeof hemi.intensity === 'number') hemi.intensity = p.hemi.intensity * opt.hemiScale;
    }

    // 3) 앰비언트(선택)
    const amb = bindings.ambientLight;
    if (amb) {
      if (amb.color && typeof amb.color.setHex === 'function') amb.color.setHex(p.ambient.hex);
      if (typeof amb.intensity === 'number') amb.intensity = p.ambient.intensity * opt.ambientScale;
    }

    // 4) 안개 — 색 · 밀도
    const fog = bindings.fog;
    if (fog) {
      if (fog.color && typeof fog.color.setHex === 'function') fog.color.setHex(p.fog.hex);
      const density = p.fog.density * opt.fogDensityScale;
      if (typeof fog.density === 'number') fog.density = density;
      else if (typeof fog.near === 'number' && typeof fog.far === 'number') {
        const far = clamp(1.1 / Math.max(density, 1e-4), 40, 400);
        fog.far = far; fog.near = far * 0.09;
      }
    }

    // 5) 하늘 돔 — 그라데이션 4색 + 태양 글로우 방향
    const sky = bindings.skyDome;
    if (sky) {
      const u = (sky.material && sky.material.uniforms) || sky.uniforms || null;
      if (u) {
        setUniform(u.uTop, p.sky.topHex);
        setUniform(u.uMid, p.sky.midHex);
        setUniform(u.uHorizon, p.sky.horizonHex);
        setUniform(u.uGround, p.sky.groundHex);
        if (u.uSunDir && u.uSunDir.value && typeof u.uSunDir.value.set === 'function') {
          u.uSunDir.value.set(p.sun.glowDirX, p.sun.glowDirY, p.sun.glowDirZ);
        }
        if (u.uSunColor) setUniform(u.uSunColor, p.sun.hex);
      } else if (sky.isColor && typeof sky.setHex === 'function') {
        sky.setHex(p.sky.midHex);
      } else if (sky.material && sky.material.color && typeof sky.material.color.setHex === 'function') {
        sky.material.color.setHex(p.sky.midHex);
      }
    }

    // 6) 등불 — 시간대 배율 (낮 0 · 노을 0→0.65 · 밤 1.0)
    for (let i = 0; i < bindings.lanterns.length; i++) applyEntry(bindings.lanterns[i], p.lanternIntensity, false);
    // 7) 창문 불빛 — 같은 곡선
    for (let i = 0; i < bindings.windows.length; i++) applyEntry(bindings.windows[i], p.windowIntensity, false);
    // 8) 24시간 활활 유지 예외 — 대장간 화덕 · 광장 모닥불 · 실내 벽난로 (항상 1.0)
    for (let i = 0; i < bindings.alwaysOnFires.length; i++) applyEntry(bindings.alwaysOnFires[i], ALWAYS_ON, true);
    // 9) 시간대 틴트 재질(원경 구릉 실루엣 등 — 안개·조명을 받지 않는 기본 재질)
    for (let i = 0; i < bindings.tintMaterials.length; i++) {
      const raw = bindings.tintMaterials[i];
      if (!raw) continue;
      const mat = raw.isMaterial ? raw : (raw.material || null);
      if (!mat || !mat.color || typeof mat.color.getHex !== 'function') continue;
      const baseHex = cachedBase(mat, 'tint', () => mat.color.getHex());
      mat.color.setHex(mulHex(baseHex, p.tintHex));
    }

    return getState();
  }

  function setHour(h) {
    hour = normalizeHour(h);
    profile = sampleHour(hour);
    return applyCurrent();
  }

  function advance(dtSeconds) {
    const dt = Number(dtSeconds);
    if (!Number.isFinite(dt) || dt <= 0) return getState();
    elapsed += dt;
    hour = normalizeHour(hour + dt * (DAY_HOURS / opt.dayLengthSeconds));
    profile = sampleHour(hour);
    return applyCurrent();
  }

  function setPhase(name) {
    let key = null;
    if (typeof name === 'string') {
      if (PHASES[name]) key = name;
      else {
        for (let i = 0; i < PHASE_ORDER.length; i++) {
          const k = PHASE_ORDER[i];
          if (PHASES[k].labelKo === name) { key = k; break; }
        }
      }
    }
    if (!key) return getState();
    return setHour(PHASES[key].anchor);
  }

  function applyToScene(patch) {
    if (patch && typeof patch === 'object') {
      if ('sunLight' in patch) bindings.sunLight = patch.sunLight || null;
      if ('hemiLight' in patch) bindings.hemiLight = patch.hemiLight || null;
      if ('ambientLight' in patch) bindings.ambientLight = patch.ambientLight || null;
      if ('fog' in patch) bindings.fog = patch.fog || null;
      if ('skyDome' in patch) bindings.skyDome = patch.skyDome || null;
      if (Array.isArray(patch.lanterns)) bindings.lanterns = patch.lanterns.slice();
      if (Array.isArray(patch.windows)) bindings.windows = patch.windows.slice();
      if (Array.isArray(patch.alwaysOnFires)) bindings.alwaysOnFires = patch.alwaysOnFires.slice();
      if (Array.isArray(patch.tintMaterials)) bindings.tintMaterials = patch.tintMaterials.slice();
    }
    return applyCurrent();
  }

  function getState() {
    const p = profile;
    const li = p.lanternIntensity;
    const hud = formatHud(hour);
    return {
      module: MODULE_ID, version: MODULE_VERSION,
      hour,
      elapsed,
      dayLengthSeconds: opt.dayLengthSeconds,
      // 시간대
      phase: p.phase,
      phaseLabelKo: hud.phaseLabelKo,
      phaseIcon: p.phaseIcon,
      // HUD 표시용 — 미니맵 모서리 소형 뱃지에 그대로 꽂는다
      clockText: hud.clockText,
      displayBadge: hud.displayBadge,
      // 밤 이벤트 해금 신호 ('밤의 전령' · '모닥불 뒷소문')
      isNightEventOpen: p.isNightEventOpen,
      nightEvents: p.isNightEventOpen ? NIGHT_EVENTS.slice() : [],
      // 점등 배율
      lanternIntensity: li,
      windowIntensity: p.windowIntensity,
      alwaysOnFireIntensity: ALWAYS_ON,
      lanterns: { intensity: li, on: li > 0.0005 },
      windows: { intensity: p.windowIntensity, on: p.windowIntensity > 0.0005 },
      alwaysOnFires: { intensity: ALWAYS_ON, alwaysOn: true },
      // 씬 값
      sun: { hex: p.sun.css, intensity: p.sun.intensity * opt.sunScale, az: p.sun.az, el: p.sun.el, direction: [p.sun.dirX, p.sun.dirY, p.sun.dirZ] },
      hemi: { sky: p.hemi.skyCss, ground: p.hemi.groundCss, intensity: p.hemi.intensity * opt.hemiScale },
      ambient: { color: p.ambient.css, intensity: p.ambient.intensity * opt.ambientScale },
      fog: { color: p.fog.css, density: p.fog.density * opt.fogDensityScale },
      sky: { top: p.sky.topCss, mid: p.sky.midCss, horizon: p.sky.horizonCss, ground: p.sky.groundCss },
      tint: p.tintCss
    };
  }

  return {
    module: MODULE_ID,
    version: MODULE_VERSION,
    setHour,
    advance,
    setPhase,
    getState,
    applyToScene,
    getMorningStart: () => PHASE_WINDOWS.morning.start,
    getHour: () => hour,
    getProfile: () => sampleHour(hour),
    getBindings: () => bindings
  };
}

export default createDayNightCycle;
