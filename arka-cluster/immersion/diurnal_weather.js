/* 《아르카 성단》 4대 몰입 키트 — ④ 행성 시간대 · 날씨 (diurnal_weather.js)
 * ─────────────────────────────────────────────────────────────────────────
 * 시간 t(0~24h)에 따른 사선 빔(God-rays) 색온도 · 각도 · 안개 밀도 곡선.
 *  · aurelion_silo : 천창 사선 빔 색온도 새벽 #ffd9b0 → 정오 #fff4dc → 황혼 #f2a765 → 심야 #7088b8
 *  · selene_dock   : 은빛 달빛 + 강설/성진 강하 시 거울 수면 파문
 *                    (uRippleIntensity 유니폼 + 동심원 링 생성 · RIPPLE_GLSL 청크)
 *  · 기존 신의 버튼 '시간의 호흡'(⏸ 1× 5× 30×)과 연동:
 *       TIME_SCALES [0,1,5,30] · DAYS_PER_SIM_SEC 0.5  (arka-cluster/physics/orbital-engine.js 와 동일)
 *       또는 hourProvider 로 timeFlow.day()%1*24 를 그대로 넘겨 동기화.
 *
 * THREE 비의존(순수 데이터 + GLSL 문자열) · ES module.
 * ─────────────────────────────────────────────────────────────────────────
 */

export const DIURNAL_KIT_VERSION = '1.0.0';
export const TIME_SCALES = Object.freeze([0, 1, 5, 30]);
export const TIME_LABELS = Object.freeze(['⏸', '1×', '5×', '30×']);
export const DAYS_PER_SIM_SEC = 0.5; /* arka-cluster orbital-engine TUNING 과 동일 — 1× = 0.5 성단일/초 */

export const PLANET_IDS = Object.freeze(['aurelion_silo', 'selene_dock']);

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

/* ── 색 유틸 (linear-light 보간) ─────────────────────────────────────────── */
export function hexToRgb(hex) {
  const h = String(hex).replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
export function rgbToHex(rgb) {
  const to = (v) => clamp(Math.round(v * 255), 0, 255).toString(16).padStart(2, '0');
  return '#' + to(rgb[0]) + to(rgb[1]) + to(rgb[2]);
}
const srgbToLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const linToSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(clamp(c, 0, 1), 1 / 2.4) - 0.055);
export function mixHex(a, b, t) {
  const A = hexToRgb(a).map(srgbToLin), B = hexToRgb(b).map(srgbToLin);
  return rgbToHex([linToSrgb(lerp(A[0], B[0], t)), linToSrgb(lerp(A[1], B[1], t)), linToSrgb(lerp(A[2], B[2], t))]);
}

/* ── 시간대 키프레임 ─────────────────────────────────────────────────────── */
export const AURELION_STOPS = Object.freeze([
  Object.freeze({ hour: 0.0, key: 'midnight', label: '심야', beamColor: '#7088b8', beamIntensity: 0.34, slantDeg: 14, azimuthDeg: 18, fogDensity: 0.50, ambientColor: '#3d4c74', ambientIntensity: 0.24, skyColor: '#0b1226', exposure: 0.94, tempK: 8600 }),
  Object.freeze({ hour: 5.5, key: 'dawn', label: '새벽', beamColor: '#ffd9b0', beamIntensity: 0.72, slantDeg: 26, azimuthDeg: 62, fogDensity: 0.60, ambientColor: '#c8a98f', ambientIntensity: 0.34, skyColor: '#2a2438', exposure: 1.02, tempK: 3300 }),
  Object.freeze({ hour: 12.0, key: 'noon', label: '정오', beamColor: '#fff4dc', beamIntensity: 1.00, slantDeg: 3, azimuthDeg: 4, fogDensity: 0.26, ambientColor: '#d9d2c4', ambientIntensity: 0.52, skyColor: '#8ea3c8', exposure: 1.12, tempK: 5600 }),
  Object.freeze({ hour: 18.5, key: 'dusk', label: '황혼', beamColor: '#f2a765', beamIntensity: 0.86, slantDeg: 28, azimuthDeg: -58, fogDensity: 0.64, ambientColor: '#b98a6c', ambientIntensity: 0.36, skyColor: '#3a2330', exposure: 1.00, tempK: 2700 }),
  Object.freeze({ hour: 24.0, key: 'midnight', label: '심야', beamColor: '#7088b8', beamIntensity: 0.34, slantDeg: 14, azimuthDeg: 18, fogDensity: 0.50, ambientColor: '#3d4c74', ambientIntensity: 0.24, skyColor: '#0b1226', exposure: 0.94, tempK: 8600 })
]);

export const SELENE_STOPS = Object.freeze([
  Object.freeze({ hour: 0.0, key: 'midnight', label: '심야', beamColor: '#cfe0ff', beamIntensity: 1.00, slantDeg: 10, azimuthDeg: -24, fogDensity: 0.44, ambientColor: '#5a6f96', ambientIntensity: 0.30, skyColor: '#0a1020', exposure: 0.98, tempK: 9200 }),
  Object.freeze({ hour: 5.5, key: 'dawn', label: '여명', beamColor: '#b9c9ea', beamIntensity: 0.78, slantDeg: 22, azimuthDeg: -48, fogDensity: 0.52, ambientColor: '#6a7fa8', ambientIntensity: 0.28, skyColor: '#121a2e', exposure: 0.96, tempK: 8000 }),
  Object.freeze({ hour: 12.0, key: 'noon', label: '백주', beamColor: '#eef3fc', beamIntensity: 0.64, slantDeg: 4, azimuthDeg: -12, fogDensity: 0.22, ambientColor: '#93a4c2', ambientIntensity: 0.42, skyColor: '#3c4a66', exposure: 1.02, tempK: 6800 }),
  Object.freeze({ hour: 18.5, key: 'dusk', label: '황혼', beamColor: '#d8cde8', beamIntensity: 0.82, slantDeg: 24, azimuthDeg: 40, fogDensity: 0.50, ambientColor: '#7d7aa6', ambientIntensity: 0.30, skyColor: '#1a1a32', exposure: 0.97, tempK: 7400 }),
  Object.freeze({ hour: 24.0, key: 'midnight', label: '심야', beamColor: '#cfe0ff', beamIntensity: 1.00, slantDeg: 10, azimuthDeg: -24, fogDensity: 0.44, ambientColor: '#5a6f96', ambientIntensity: 0.30, skyColor: '#0a1020', exposure: 0.98, tempK: 9200 })
]);

export const PLANET_CURVES = Object.freeze({
  aurelion_silo: Object.freeze({
    id: 'aurelion_silo', nameKo: '아우렐리온 원형 사일로', nameEn: 'AURELION · Circular Silo',
    stops: AURELION_STOPS, anchorHours: Object.freeze([5.5, 12.0, 18.5, 0.0]),
    anchorLabels: Object.freeze(['새벽', '정오', '황혼', '심야']),
    phaseBounds: Object.freeze([[4.4, 8.2, '새벽'], [8.2, 16.6, '정오'], [16.6, 20.2, '황혼'], [20.2, 24.0, '심야'], [0.0, 4.4, '심야']])
  }),
  selene_dock: Object.freeze({
    id: 'selene_dock', nameKo: '셀레네 수면 도크', nameEn: 'SELENE · Water Dock',
    stops: SELENE_STOPS, anchorHours: Object.freeze([0.0, 5.5, 12.0, 18.5]),
    anchorLabels: Object.freeze(['심야', '여명', '백주', '황혼']),
    phaseBounds: Object.freeze([[4.4, 8.2, '여명'], [8.2, 16.6, '백주'], [16.6, 20.2, '황혼'], [20.2, 24.0, '심야'], [0.0, 4.4, '심야']])
  })
});

export function wrapHour(h) { let x = Number(h) || 0; x = x % 24; if (x < 0) x += 24; return x; }
export function formatHour(h) {
  const x = wrapHour(h); const hh = Math.floor(x); const mm = Math.floor((x - hh) * 60);
  return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
}
export function phaseLabelFor(planetId, hour) {
  const P = PLANET_CURVES[planetId] || PLANET_CURVES.aurelion_silo;
  const h = wrapHour(hour);
  for (const [a, b, label] of P.phaseBounds) if (h >= a && h < b) return label;
  return P.stops[0].label;
}

function sampleStops(stops, hour) {
  const h = wrapHour(hour);
  let i = 0;
  for (let k = 0; k < stops.length - 1; k++) { if (h >= stops[k].hour && h <= stops[k + 1].hour) { i = k; break; } }
  const a = stops[i], b = stops[i + 1] || stops[i];
  const span = b.hour - a.hour || 1;
  const t = clamp((h - a.hour) / span, 0, 1);
  const s = t * t * (3 - 2 * t); /* cosine-ish smoothstep — 부드러운 가속 */
  const mixNum = (k) => lerp(a[k], b[k], s);
  const mA = 1e6 / a.tempK, mB = 1e6 / b.tempK;
  const tempK = Math.round(1e6 / lerp(mA, mB, s));
  const slant = mixNum('slantDeg'), az = mixNum('azimuthDeg');
  const slantRad = slant * Math.PI / 180, azRad = az * Math.PI / 180;
  const dir = [Math.sin(slantRad) * Math.sin(azRad), -Math.cos(slantRad), Math.sin(slantRad) * Math.cos(azRad)];
  return {
    beamColor: mixHex(a.beamColor, b.beamColor, s),
    beamIntensity: +mixNum('beamIntensity').toFixed(4),
    slantDeg: +slant.toFixed(2), azimuthDeg: +az.toFixed(2), elevationDeg: +(90 - slant).toFixed(2),
    dir: dir.map((v) => +v.toFixed(4)),
    fogDensity: +mixNum('fogDensity').toFixed(4),
    ambientColor: mixHex(a.ambientColor, b.ambientColor, s),
    ambientIntensity: +mixNum('ambientIntensity').toFixed(4),
    skyColor: mixHex(a.skyColor, b.skyColor, s),
    exposure: +mixNum('exposure').toFixed(4),
    tempK,
    segT: +s.toFixed(3)
  };
}

/**
 * 행성 시간대·날씨 샘플 — 순수 함수.
 * @param {'aurelion_silo'|'selene_dock'} planetId
 * @param {number} hour 0~24
 * @param {{weather?:{snow?:number, stardust?:number}}} [opts]
 */
export function sampleDiurnal(planetId, hour, opts = {}) {
  const pid = PLANET_CURVES[planetId] ? planetId : 'aurelion_silo';
  const P = PLANET_CURVES[pid];
  const h = wrapHour(hour);
  const base = sampleStops(P.stops, h);
  const w = opts.weather || {};
  const snow = clamp(Number(w.snow) || 0, 0, 1);
  const stardust = clamp(Number(w.stardust) || 0, 0, 1);
  const fogDensity = +clamp(base.fogDensity + snow * 0.17 + stardust * 0.06, 0.05, 0.95).toFixed(4);
  const beamIntensity = +(base.beamIntensity * (1 - snow * 0.20 + stardust * 0.10)).toFixed(4);
  const beamRgb = hexToRgb(base.beamColor).map(srgbToLin);
  const ambientRgb = hexToRgb(base.ambientColor).map(srgbToLin);
  const skyRgb = hexToRgb(base.skyColor).map(srgbToLin);
  const fogColor = mixHex(base.skyColor, base.beamColor, 0.36);

  let water = null;
  if (pid === 'selene_dock') {
    /* 거울 수면 — 평온한 잔물결(기저) + 강설/성진 강하 시 동심원 파문 */
    const ambientRipple = 0.06 + 0.035 * Math.sin((h / 24) * TAU * 2 + 0.8);
    const rippleIntensity = +clamp(ambientRipple + snow * 0.92 + stardust * 0.70, 0, 1.35).toFixed(4);
    const rippleRate = +(0.35 + snow * 0.55 + stardust * 0.40).toFixed(3);
    const rippleColorHex = mixHex('#cfe0ff', '#ffffff', 0.18 + 0.22 * snow);
    water = {
      uRippleIntensity: rippleIntensity, rippleRate,
      rippleColorHex, rippleColorRgb: hexToRgb(rippleColorHex).map(srgbToLin),
      ringSpeed: 1.35, ringLife: 2.6, ringCount: 3,
      snowCount: Math.round(snow * 2400), snowFallSpeed: +(0.55 + 0.55 * snow).toFixed(3),
      snowDrift: +(0.18 + 0.24 * snow).toFixed(3), mistDensity: fogDensity
    };
  }
  return {
    planet: pid, nameKo: P.nameKo,
    hour: +h.toFixed(3), hourLabel: formatHour(h), phaseLabel: phaseLabelFor(pid, h),
    beam: {
      colorHex: base.beamColor, rgb: beamRgb.map((v) => +v.toFixed(4)),
      intensity: beamIntensity, slantDeg: base.slantDeg, azimuthDeg: base.azimuthDeg,
      elevationDeg: base.elevationDeg, dir: base.dir, tempK: base.tempK
    },
    fog: { density: fogDensity, colorHex: fogColor, rgb: hexToRgb(fogColor).map((v) => +v.toFixed(4)) },
    ambient: { colorHex: base.ambientColor, rgb: ambientRgb.map((v) => +v.toFixed(4)), intensity: base.ambientIntensity },
    sky: { colorHex: base.skyColor, rgb: skyRgb.map((v) => +v.toFixed(4)) },
    exposure: base.exposure, weather: { snow, stardust }, water
  };
}

/** 시간의 호흡 배속 연동 — hour 를 dtReal·scale 만큼 전진(0~24 래핑). */
export function advanceHour(hour, dtReal, timeScale = 1, opts = {}) {
  const scale = Number(timeScale) || 0;
  const daysPerSec = opts.daysPerSimSec != null ? opts.daysPerSimSec : DAYS_PER_SIM_SEC;
  const gain = opts.timeGain != null ? opts.timeGain : 1;
  return wrapHour(wrapHour(hour) + Math.max(0, Number(dtReal) || 0) * scale * daysPerSec * 24 * gain);
}

/* ── 수면 파문 셰이더 청크 (THREE.ShaderMaterial fragment 용) ─────────────── */
export const RIPPLE_GLSL = /* glsl */`
uniform float uRippleIntensity;
uniform float uRippleTime;

float arkaRippleLayer(vec2 p, float t, float cellScale, float seed) {
  vec2 q = p * cellScale + vec2(seed * 3.7, seed * 1.9);
  vec2 cell = floor(q);
  vec2 f = fract(q) - 0.5;
  float h = fract(sin(dot(cell, vec2(127.1, 311.7)) + seed * 17.0) * 43758.5453);
  float h2 = fract(sin(dot(cell, vec2(269.5, 183.3)) + seed * 41.0) * 24634.6345);
  float rate = 0.20 + 0.22 * h;
  float phase = fract(t * rate + h);
  vec2 c = (vec2(h2, fract(h * 7.13)) - 0.5) * 0.55;
  float d = length(f - c);
  float r = phase * 0.46;
  float w = 0.034 + 0.022 * (1.0 - phase);
  float x = (d - r) / w;
  float ring = sin((d - r) * 95.0) * exp(-x * x);
  float env = (1.0 - phase) * smoothstep(0.0, 0.06, phase);
  return ring * env;
}

/* 동심원 파문 높이장 — 서로 다른 셀 스케일 2겹이 겹쳐 잔물결+큰 파문을 만든다 */
float arkaWaterHeight(vec2 p, float t, float intensity) {
  float h = arkaRippleLayer(p, t, 0.17, 1.0) * 0.65
          + arkaRippleLayer(p, t * 1.17 + 5.0, 0.27, 3.0) * 0.45;
  return h * intensity;
}

/* 유한차분 노멀 — 거울 수면의 흔들림 */
vec3 arkaWaterNormal(vec2 p, float t, float intensity) {
  float e = 0.045;
  float hL = arkaWaterHeight(p - vec2(e, 0.0), t, intensity);
  float hR = arkaWaterHeight(p + vec2(e, 0.0), t, intensity);
  float hD = arkaWaterHeight(p - vec2(0.0, e), t, intensity);
  float hU = arkaWaterHeight(p + vec2(0.0, e), t, intensity);
  return normalize(vec3((hL - hR) * 9.0, 1.0, (hD - hU) * 9.0));
}
`;

/* ── CPU 동심원 링 생성기 (2D 오버레이 · 인스턴스 링 메시용) ──────────────── */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const RING_SPEED = 1.35;
export const RING_LIFE = 2.6;
export const RING_COUNT = 3;

/** 한 물방울 → 동심원 링 3겹 디스크립터 (Franklin식 확산). */
export function concentricRings(x, z, ageSec, strength = 1) {
  const rings = [];
  const phaseGap = 0.34;
  for (let k = 0; k < RING_COUNT; k++) {
    const age = ageSec - k * phaseGap; if (age <= 0 || age > RING_LIFE) continue;
    const u = age / RING_LIFE;
    rings.push({
      x, z, k, age: +age.toFixed(3),
      radius: +(0.12 + RING_SPEED * age).toFixed(3),
      alpha: +(strength * Math.pow(1 - u, 1.6) * (k === 0 ? 0.95 : 0.55 / k)).toFixed(3),
      width: +(0.06 + 0.05 * (1 - u)).toFixed(3)
    });
  }
  return rings;
}

export function createRippleField(opts = {}) {
  const width = opts.width != null ? opts.width : 52;
  const depth = opts.depth != null ? opts.depth : 84;
  const maxRipples = opts.maxRipples || 28;
  const seed = opts.seed || 20270102;
  let rng = mulberry32(seed);
  let seq = 0, acc = 0;
  let list = [];
  return {
    list() { return list; },
    reset() { list = []; acc = 0; seq = 0; rng = mulberry32(seed); },
    spawn(x, z, strength = 1) {
      const r = { id: ++seq, x: +(x != null ? x : (rng() * 2 - 1) * width * 0.42).toFixed(2), z: +(z != null ? z : (rng() * 2 - 1) * depth * 0.42).toFixed(2), age: 0, strength: clamp(strength, 0, 1) };
      list.push(r); if (list.length > maxRipples) list.shift();
      return r;
    },
    update(dt, intensity = 0.5, rate = 1) {
      const step = Math.max(0, Number(dt) || 0);
      acc += step * (0.35 + clamp(intensity, 0, 1.4) * 7.2) * Math.max(0.1, rate);
      let guard = 0;
      while (acc >= 1 && guard++ < 12) { acc -= 1; this.spawn(null, null, 0.55 + 0.45 * rng()); }
      for (const r of list) r.age += step;
      list = list.filter((r) => r.age <= RING_LIFE);
      return list;
    },
    /** 모든 물방울의 현재 동심원 링 평탄화 목록 */
    rings() { const out = []; for (const r of list) for (const ring of concentricRings(r.x, r.z, r.age, r.strength)) out.push(ring); return out; }
  };
}

/* ── 상태ful 사이클 (데모 · 통합 공용) ───────────────────────────────────── */
export function createDiurnalWeather(options = {}) {
  let planet = PLANET_CURVES[options.planet] ? options.planet : 'aurelion_silo';
  let hour = wrapHour(options.hour != null ? options.hour : 5.5);
  let scaleIdx = options.scaleIdx != null ? options.scaleIdx : (options.timeScale != null ? Math.max(0, TIME_SCALES.indexOf(options.timeScale)) : 1);
  if (scaleIdx < 0) scaleIdx = 1;
  let weather = { snow: clamp((options.weather && options.weather.snow) || 0, 0, 1), stardust: clamp((options.weather && options.weather.stardust) || 0, 0, 1) };
  let hourProvider = typeof options.hourProvider === 'function' ? options.hourProvider : null;
  let elapsed = 0, rippleTime = options.rippleTime != null ? options.rippleTime : 0;
  const timeGain = options.timeGain != null ? options.timeGain : 1;

  /* 통합용 ShaderMaterial 유니폼 슬롯 — 라이브에서 그대로 꽂아 넣고 tick 이 갱신한다. */
  const uniforms = {
    uBeamColor: { value: [1, 0.8, 0.6] }, uBeamIntensity: { value: 0.7 }, uBeamDir: { value: [0, -1, 0] },
    uFogDensity: { value: 0.4 }, uAmbientColor: { value: [0.6, 0.6, 0.6] }, uAmbientIntensity: { value: 0.3 },
    uRippleIntensity: { value: 0.06 }, uRippleTime: { value: rippleTime },
    uRippleColor: { value: [0.8, 0.88, 1.0] }, uSnow: { value: 0 }
  };

  let state = sampleDiurnal(planet, hour, { weather });
  function pushUniforms() {
    uniforms.uBeamColor.value = state.beam.rgb.slice();
    uniforms.uBeamIntensity.value = state.beam.intensity;
    uniforms.uBeamDir.value = state.beam.dir.slice();
    uniforms.uFogDensity.value = state.fog.density;
    uniforms.uAmbientColor.value = state.ambient.rgb.slice();
    uniforms.uAmbientIntensity.value = state.ambient.intensity;
    uniforms.uSnow.value = weather.snow;
    if (state.water) { uniforms.uRippleIntensity.value = state.water.uRippleIntensity; uniforms.uRippleColor.value = state.water.rippleColorRgb.slice(); }
    else uniforms.uRippleIntensity.value = 0.0;
    uniforms.uRippleTime.value = rippleTime;
  }
  function refresh() { state = sampleDiurnal(planet, hour, { weather }); pushUniforms(); return state; }
  function tick(dtReal) {
    const dt = Math.max(0, Number(dtReal) || 0);
    elapsed += dt;
    if (hourProvider) hour = wrapHour(hourProvider());
    else hour = advanceHour(hour, dt, TIME_SCALES[scaleIdx], { timeGain });
    rippleTime += dt * (0.55 + 0.45 * Math.min(4, Math.max(1, TIME_SCALES[scaleIdx] || 1)));
    return refresh();
  }
  pushUniforms();
  return {
    uniforms,
    tick,
    sample() { return state; },
    getState() { return Object.assign({}, state, { elapsed: +elapsed.toFixed(2), rippleTime: +rippleTime.toFixed(2), scaleIdx, timeLabel: TIME_LABELS[scaleIdx] }); },
    setPlanet(id) { if (PLANET_CURVES[id]) { planet = id; refresh(); } return planet; },
    setHour(h) { hour = wrapHour(h); return refresh(); },
    setTimeScale(scaleOrIdx) {
      if (typeof scaleOrIdx === 'number' && TIME_SCALES.indexOf(scaleOrIdx) >= 0) scaleIdx = TIME_SCALES.indexOf(scaleOrIdx);
      else scaleIdx = clamp(Math.round(Number(scaleOrIdx) || 0), 0, TIME_SCALES.length - 1);
      return TIME_SCALES[scaleIdx];
    },
    setWeather(w) { if (w && w.snow != null) weather.snow = clamp(Number(w.snow) || 0, 0, 1); if (w && w.stardust != null) weather.stardust = clamp(Number(w.stardust) || 0, 0, 1); return refresh(); },
    setHourProvider(fn) { hourProvider = typeof fn === 'function' ? fn : null; return !!hourProvider; },
    hour() { return hour; },
    planet() { return planet; },
    scale() { return TIME_SCALES[scaleIdx]; }
  };
}

/* ── THREE 씬 반영 헬퍼 (THREE import 없이 덕타이핑) ────────────────────────
 * refs = { keyLight, fillLight, fog, renderer, beamUniforms, waterUniforms, keyIntensityScale, fillIntensityScale, fogScale }
 * — keyLight/fillLight 는 .color.set(hex) · .intensity 를 가진 THREE Light.
 * — fog 는 THREE.Fog / FogExp2 (.color.set, .density). */
export function applyToScene(state, refs = {}) {
  const out = {};
  if (refs.keyLight && refs.keyLight.color) {
    refs.keyLight.color.set(state.beam.colorHex);
    if (refs.applyIntensity !== false) refs.keyLight.intensity = state.beam.intensity * (refs.keyIntensityScale != null ? refs.keyIntensityScale : 1.55);
    out.keyIntensity = refs.keyLight.intensity;
  }
  if (refs.fillLight && refs.fillLight.color) {
    refs.fillLight.color.set(state.ambient.colorHex);
    if (refs.applyIntensity !== false) refs.fillLight.intensity = state.ambient.intensity * (refs.fillIntensityScale != null ? refs.fillIntensityScale : 1.0);
    out.fillIntensity = refs.fillLight.intensity;
  }
  if (refs.fog && refs.fog.color) {
    refs.fog.color.set(state.fog.colorHex);
    if ('density' in refs.fog) { refs.fog.density = state.fog.density * (refs.fogScale != null ? refs.fogScale : 0.05); out.fogDensity = refs.fog.density; }
  }
  if (refs.renderer && 'toneMappingExposure' in refs.renderer) { refs.renderer.toneMappingExposure = state.exposure; out.exposure = state.exposure; }
  const bu = refs.beamUniforms, wu = refs.waterUniforms;
  if (bu) {
    if (bu.uBeamColor) bu.uBeamColor.value = state.beam.rgb.slice();
    if (bu.uBeamIntensity) bu.uBeamIntensity.value = state.beam.intensity;
    if (bu.uBeamDir) bu.uBeamDir.value = state.beam.dir.slice();
  }
  if (wu) {
    if (wu.uRippleIntensity) wu.uRippleIntensity.value = state.water ? state.water.uRippleIntensity : 0;
    if (wu.uRippleColor && state.water) wu.uRippleColor.value = state.water.rippleColorRgb.slice();
  }
  return out;
}

/** 검증용 — 스펙 앵커 색·안개·파문 단조 확인. */
export function verifyDiurnalCurves() {
  const checks = [];
  const anchors = [
    ['aurelion_silo', 5.5, '#ffd9b0', '새벽'], ['aurelion_silo', 12, '#fff4dc', '정오'],
    ['aurelion_silo', 18.5, '#f2a765', '황혼'], ['aurelion_silo', 0, '#7088b8', '심야']
  ];
  for (const [p, h, hex, label] of anchors) {
    const s = sampleDiurnal(p, h);
    checks.push({ name: p + '@' + h + ':' + label, ok: s.beam.colorHex.toLowerCase() === hex.toLowerCase() && s.phaseLabel === label, got: s.beam.colorHex, want: hex });
  }
  const dawn = sampleDiurnal('aurelion_silo', 5.5), noon = sampleDiurnal('aurelion_silo', 12), dusk = sampleDiurnal('aurelion_silo', 18.5), mid = sampleDiurnal('aurelion_silo', 0);
  checks.push({ name: 'fog: 정오 < 새벽 < 황혼', ok: noon.fog.density < dawn.fog.density && dawn.fog.density < dusk.fog.density, got: [noon.fog.density, dawn.fog.density, dusk.fog.density] });
  checks.push({ name: 'beam: 정오가 가장 밝고 심야가 가장 약함', ok: noon.beam.intensity > dawn.beam.intensity && dawn.beam.intensity > mid.beam.intensity && noon.beam.intensity > dusk.beam.intensity, got: [dawn.beam.intensity, noon.beam.intensity, dusk.beam.intensity, mid.beam.intensity] });
  checks.push({ name: 'slant: 정오가 가장 수직', ok: noon.beam.slantDeg < dawn.beam.slantDeg && noon.beam.slantDeg < dusk.beam.slantDeg, got: [dawn.beam.slantDeg, noon.beam.slantDeg, dusk.beam.slantDeg] });
  const clear = sampleDiurnal('selene_dock', 0, { weather: { snow: 0 } });
  const snow = sampleDiurnal('selene_dock', 0, { weather: { snow: 1 } });
  checks.push({ name: 'selene: 강설 시 uRippleIntensity 상승 (≥0.8)', ok: snow.water.uRippleIntensity >= 0.8 && snow.water.uRippleIntensity > clear.water.uRippleIntensity + 0.5, got: [clear.water.uRippleIntensity, snow.water.uRippleIntensity] });
  checks.push({ name: 'selene: 강설 시 안개 밀도 상승', ok: snow.fog.density > clear.fog.density, got: [clear.fog.density, snow.fog.density] });
  checks.push({ name: '연속성: 23.99h → 0.01h 색 점프 없음', ok: (() => { const a = sampleDiurnal('aurelion_silo', 23.99), b = sampleDiurnal('aurelion_silo', 0.01); return Math.abs(a.beam.intensity - b.beam.intensity) < 0.02 && a.beam.slantDeg - b.beam.slantDeg < 0.5; })() });
  return { ok: checks.every((c) => c.ok), checks };
}

export default {
  sampleDiurnal, createDiurnalWeather, advanceHour, applyToScene, createRippleField, concentricRings, verifyDiurnalCurves,
  RIPPLE_GLSL, AURELION_STOPS, SELENE_STOPS, PLANET_CURVES, PLANET_IDS, TIME_SCALES, TIME_LABELS, DAYS_PER_SIM_SEC
};
