// AAA4 — 타겟 적 붉은 외곽선 · 보스전 검은 금빛 마법진 아레나 연출 프리셋 (독립 신규 모듈)
// 순수 ES module: DOM 없음, Math.random 없음, 오염 입력 fail-closed(descriptor 스냅샷, getter 미실행).
// 숫자는 전부 테스트 가설이며 본편 통합·실렌더·실기기 성능은 미검증이다.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only', integration: 'not-verified', render: 'not-verified', device: 'not-verified',
});

export const OUTLINE_KINDS = Object.freeze(['normal', 'elite', 'boss', 'locked']);
export const BOSS_IDS = Object.freeze(['blood_lord', 'fallen_archbishop', 'abyss_avatar']);
export const QUALITY_IDS = Object.freeze(['desktop', 'mobile']);

export const LIMITS = Object.freeze({
  outlineWidthPx: 6, outlinePulseHz: 3, outlineOpacity: 1,
  arenaRadiusM: 30, ringCount: 5, runeCountPerRing: 72, pillarCount: 12,
  particlesDesktop: 900, particlesMobile: 360, rotationDegPerSec: 45,
  fogDensity: 0.08, lightIntensity: 3, phases: 3,
});

// 타겟 외곽선: 전부 붉은 계열(R 우세)이어야 적 타겟으로 읽힌다. 등급이 오를수록 굵고 진하다.
export const TARGET_OUTLINES = Object.freeze([
  Object.freeze({ id: 'outline_normal', kind: 'normal', labelKo: '일반 적 외곽선', color: '#e33b2e', widthPx: 2, opacity: 0.75, pulseHz: 0, depthTest: true }),
  Object.freeze({ id: 'outline_elite', kind: 'elite', labelKo: '정예 적 외곽선', color: '#f04a24', widthPx: 3, opacity: 0.88, pulseHz: 1.2, depthTest: true }),
  Object.freeze({ id: 'outline_boss', kind: 'boss', labelKo: '보스 외곽선', color: '#ff2a1a', widthPx: 4.5, opacity: 1, pulseHz: 1.8, depthTest: false }),
  Object.freeze({ id: 'outline_locked', kind: 'locked', labelKo: '고정 타겟 외곽선', color: '#ff6a3d', widthPx: 3.5, opacity: 0.95, pulseHz: 2.4, depthTest: false }),
]);

function arena(id, bossId, labelKo, radiusM, rings, pillars, particles, fog) {
  return Object.freeze({
    id, bossId, labelKo, radiusM,
    baseColor: '#0a0908', accentColor: '#d4a437', runeColor: '#f2c14e',
    rings: Object.freeze(rings.map((r) => Object.freeze(r))),
    pillarCount: pillars, pillarHeightM: 6,
    particlesDesktop: particles[0], particlesMobile: particles[1],
    fogDensity: fog, lightIntensity: 1.6,
    // 페이즈가 오르면 회전·입자가 단조 증가한다(연출 고조).
    phaseScale: Object.freeze([
      Object.freeze({ phase: 1, rotationScale: 1, particleScale: 1, accentBoost: 0 }),
      Object.freeze({ phase: 2, rotationScale: 1.6, particleScale: 1.35, accentBoost: 0.25 }),
      Object.freeze({ phase: 3, rotationScale: 2.4, particleScale: 1.7, accentBoost: 0.5 }),
    ]),
  });
}

// 보스 아레나: 검은 바닥(baseColor 어두움) + 금빛 마법진(accent R>G>B). 링 반경은 바깥으로 단조 증가.
export const BOSS_ARENAS = Object.freeze([
  arena('arena_blood_lord', 'blood_lord', '피의 군주 아레나', 16, [
    { radiusM: 4, runeCount: 24, rotationDegPerSec: 6, widthM: 0.18 },
    { radiusM: 8, runeCount: 36, rotationDegPerSec: -4, widthM: 0.22 },
    { radiusM: 13, runeCount: 48, rotationDegPerSec: 3, widthM: 0.28 },
  ], 8, [520, 210], 0.035),
  arena('arena_fallen_archbishop', 'fallen_archbishop', '타락한 대주교 아레나', 19, [
    { radiusM: 5, runeCount: 30, rotationDegPerSec: 5, widthM: 0.18 },
    { radiusM: 10, runeCount: 42, rotationDegPerSec: -3.5, widthM: 0.24 },
    { radiusM: 15, runeCount: 54, rotationDegPerSec: 2.5, widthM: 0.3 },
    { radiusM: 18, runeCount: 60, rotationDegPerSec: -2, widthM: 0.2 },
  ], 10, [680, 270], 0.045),
  arena('arena_abyss_avatar', 'abyss_avatar', '심연의 화신 아레나', 22, [
    { radiusM: 6, runeCount: 36, rotationDegPerSec: 7, widthM: 0.2 },
    { radiusM: 12, runeCount: 48, rotationDegPerSec: -5, widthM: 0.26 },
    { radiusM: 17, runeCount: 60, rotationDegPerSec: 3.5, widthM: 0.32 },
    { radiusM: 21, runeCount: 72, rotationDegPerSec: -2.5, widthM: 0.22 },
  ], 12, [860, 340], 0.055),
]);

const HEX = /^#[0-9a-fA-F]{6}$/;
const HANGUL = /[가-힣]/;
const ID_RE = /^[a-z][a-z0-9_]*$/;

function isPlain(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
// descriptor 전용 스냅샷: accessor(getter)는 실행하지 않고 오염으로 처리한다.
function snap(v) {
  if (!isPlain(v)) return null;
  const out = {};
  for (const k of Object.getOwnPropertyNames(v)) {
    const d = Object.getOwnPropertyDescriptor(v, k);
    if (!d || !('value' in d)) return null;
    out[k] = d.value;
  }
  return out;
}
function snapArr(v) {
  if (!Array.isArray(v)) return null;
  const out = [];
  for (let i = 0; i < v.length; i++) {
    const d = Object.getOwnPropertyDescriptor(v, String(i));
    if (!d || !('value' in d)) return null; // sparse/accessor 거부
    out.push(d.value);
  }
  return out;
}
function num(v, min, max) { return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max; }
function int(v, min, max) { return Number.isInteger(v) && v >= min && v <= max; }
function rgb(hex) { return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]; }
function isRed(hex) { const [r, g, b] = rgb(hex); return r >= 150 && r > g + 60 && r > b + 60; }
function isGold(hex) { const [r, g, b] = rgb(hex); return r > g && g > b && r >= 150; }
function isDark(hex) { const [r, g, b] = rgb(hex); return r <= 40 && g <= 40 && b <= 40; }
function labelOk(v) { return typeof v === 'string' && v.length >= 2 && v.length <= 30 && HANGUL.test(v); }

export function validateOutline(raw) {
  const o = snap(raw); if (!o) return { ok: false, errors: ['not-plain-or-accessor'] };
  const e = [];
  if (typeof o.id !== 'string' || !ID_RE.test(o.id)) e.push('id');
  if (!OUTLINE_KINDS.includes(o.kind)) e.push('kind');
  if (!labelOk(o.labelKo)) e.push('labelKo');
  if (typeof o.color !== 'string' || !HEX.test(o.color) || !isRed(o.color)) e.push('color-not-red');
  if (!num(o.widthPx, 0.5, LIMITS.outlineWidthPx)) e.push('widthPx');
  if (!num(o.opacity, 0.1, LIMITS.outlineOpacity)) e.push('opacity');
  if (!num(o.pulseHz, 0, LIMITS.outlinePulseHz)) e.push('pulseHz');
  if (typeof o.depthTest !== 'boolean') e.push('depthTest');
  return { ok: e.length === 0, errors: e };
}

export function validateArena(raw) {
  const a = snap(raw); if (!a) return { ok: false, errors: ['not-plain-or-accessor'] };
  const e = [];
  if (typeof a.id !== 'string' || !ID_RE.test(a.id)) e.push('id');
  if (!BOSS_IDS.includes(a.bossId)) e.push('bossId');
  if (!labelOk(a.labelKo)) e.push('labelKo');
  if (!num(a.radiusM, 6, LIMITS.arenaRadiusM)) e.push('radiusM');
  for (const k of ['baseColor', 'accentColor', 'runeColor']) {
    if (typeof a[k] !== 'string' || !HEX.test(a[k])) e.push(k);
  }
  if (!e.includes('baseColor') && !isDark(a.baseColor)) e.push('base-not-black');
  if (!e.includes('accentColor') && !isGold(a.accentColor)) e.push('accent-not-gold');
  if (!e.includes('runeColor') && !isGold(a.runeColor)) e.push('rune-not-gold');
  const rings = snapArr(a.rings);
  if (!rings || rings.length < 2 || rings.length > LIMITS.ringCount) e.push('rings');
  else {
    let prev = 0;
    for (const r0 of rings) {
      const r = snap(r0);
      if (!r) { e.push('ring-accessor'); break; }
      if (!num(r.radiusM, 1, LIMITS.arenaRadiusM) || r.radiusM <= prev || r.radiusM > a.radiusM) e.push('ring-radius-order');
      prev = r.radiusM;
      if (!int(r.runeCount, 8, LIMITS.runeCountPerRing)) e.push('runeCount');
      if (!num(r.rotationDegPerSec, -LIMITS.rotationDegPerSec, LIMITS.rotationDegPerSec) || r.rotationDegPerSec === 0) e.push('rotation');
      if (!num(r.widthM, 0.05, 0.6)) e.push('ring-width');
    }
  }
  if (!int(a.pillarCount, 0, LIMITS.pillarCount)) e.push('pillarCount');
  if (!num(a.pillarHeightM, 1, 12)) e.push('pillarHeightM');
  if (!int(a.particlesDesktop, 0, LIMITS.particlesDesktop)) e.push('particlesDesktop');
  if (!int(a.particlesMobile, 0, LIMITS.particlesMobile)) e.push('particlesMobile');
  if (int(a.particlesDesktop, 0, LIMITS.particlesDesktop) && int(a.particlesMobile, 0, LIMITS.particlesMobile)
      && a.particlesMobile > a.particlesDesktop) e.push('mobile>desktop');
  if (!num(a.fogDensity, 0, LIMITS.fogDensity)) e.push('fogDensity');
  if (!num(a.lightIntensity, 0, LIMITS.lightIntensity)) e.push('lightIntensity');
  const ps = snapArr(a.phaseScale);
  if (!ps || ps.length !== LIMITS.phases) e.push('phaseScale');
  else {
    let pr = 0, pp = 0;
    ps.forEach((p0, i) => {
      const p = snap(p0);
      if (!p) { e.push('phase-accessor'); return; }
      if (p.phase !== i + 1) e.push('phase-order');
      if (!num(p.rotationScale, 0.5, 4) || p.rotationScale < pr) e.push('phase-rotation-monotonic');
      if (!num(p.particleScale, 0.5, 2.5) || p.particleScale < pp) e.push('phase-particle-monotonic');
      if (!num(p.accentBoost, 0, 1)) e.push('accentBoost');
      pr = p.rotationScale; pp = p.particleScale;
    });
  }
  return { ok: e.length === 0, errors: e };
}

export function validateCatalog(outlines = TARGET_OUTLINES, arenas = BOSS_ARENAS) {
  const os = snapArr(outlines), as = snapArr(arenas);
  if (!os || !as) return { ok: false, errors: ['not-array-or-sparse'] };
  const e = [];
  const ids = new Set(), kinds = new Set(), bosses = new Set();
  for (const o of os) {
    const v = validateOutline(o); if (!v.ok) e.push(...v.errors);
    const s = snap(o);
    if (s) { if (ids.has(s.id)) e.push('dup-id'); ids.add(s.id); if (kinds.has(s.kind)) e.push('dup-kind'); kinds.add(s.kind); }
  }
  for (const k of OUTLINE_KINDS) if (!kinds.has(k)) e.push('missing-kind:' + k);
  for (const a of as) {
    const v = validateArena(a); if (!v.ok) e.push(...v.errors);
    const s = snap(a);
    if (s) { if (ids.has(s.id)) e.push('dup-id'); ids.add(s.id); if (bosses.has(s.bossId)) e.push('dup-boss'); bosses.add(s.bossId); }
  }
  for (const b of BOSS_IDS) if (!bosses.has(b)) e.push('missing-boss:' + b);
  // 등급 순서: boss 외곽선이 normal보다 굵고 진해야 한다.
  const byKind = {}; for (const o of os) { const s = snap(o); if (s) byKind[s.kind] = s; }
  if (byKind.boss && byKind.normal && !(byKind.boss.widthPx > byKind.normal.widthPx && byKind.boss.opacity >= byKind.normal.opacity)) e.push('boss-outline-not-stronger');
  return { ok: e.length === 0, errors: e };
}

export function getOutline(kind) {
  if (!OUTLINE_KINDS.includes(kind)) return null;
  return TARGET_OUTLINES.find((o) => o.kind === kind) ?? null;
}
export function getArena(bossId) {
  if (!BOSS_IDS.includes(bossId)) return null;
  return BOSS_ARENAS.find((a) => a.bossId === bossId) ?? null;
}
export function listOutlines() { return [...TARGET_OUTLINES]; }
export function listArenas() { return [...BOSS_ARENAS]; }

// 거리 보정: 멀수록 살짝 굵게(상한 클램프), 가려지면 boss/locked만 벽 너머 표시 유지.
export function planTargetOutline(raw) {
  const o = snap(raw); if (!o) return { ok: false, errors: ['not-plain-or-accessor'] };
  const base = getOutline(o.kind);
  if (!base) return { ok: false, errors: ['kind'] };
  if (!num(o.distanceM, 0, 200)) return { ok: false, errors: ['distanceM'] };
  if (typeof o.occluded !== 'boolean') return { ok: false, errors: ['occluded'] };
  const reduced = o.reducedMotion === undefined ? false : o.reducedMotion;
  if (typeof reduced !== 'boolean') return { ok: false, errors: ['reducedMotion'] };
  const widthPx = Math.min(LIMITS.outlineWidthPx, base.widthPx * (1 + Math.min(o.distanceM, 60) / 120));
  return {
    ok: true, kind: base.kind, color: base.color, widthPx,
    opacity: o.occluded && base.depthTest ? base.opacity * 0.35 : base.opacity,
    pulseHz: reduced ? 0 : base.pulseHz,
    visibleThroughWall: !base.depthTest,
  };
}

// 페이즈·품질별 아레나 연출 계획. reducedMotion이면 회전 정지, 입자는 품질 상한 내 클램프.
export function planArenaPhase(raw) {
  const o = snap(raw); if (!o) return { ok: false, errors: ['not-plain-or-accessor'] };
  const arena = getArena(o.bossId);
  if (!arena) return { ok: false, errors: ['bossId'] };
  if (!int(o.phase, 1, LIMITS.phases)) return { ok: false, errors: ['phase'] };
  if (!QUALITY_IDS.includes(o.quality)) return { ok: false, errors: ['quality'] };
  const reduced = o.reducedMotion === undefined ? false : o.reducedMotion;
  if (typeof reduced !== 'boolean') return { ok: false, errors: ['reducedMotion'] };
  const scale = arena.phaseScale[o.phase - 1];
  const cap = o.quality === 'mobile' ? LIMITS.particlesMobile : LIMITS.particlesDesktop;
  const baseParticles = o.quality === 'mobile' ? arena.particlesMobile : arena.particlesDesktop;
  return {
    ok: true, bossId: arena.bossId, phase: o.phase, quality: o.quality,
    baseColor: arena.baseColor, accentColor: arena.accentColor, runeColor: arena.runeColor,
    radiusM: arena.radiusM, pillarCount: arena.pillarCount,
    particles: Math.min(cap, Math.round(baseParticles * scale.particleScale)),
    rings: arena.rings.map((r) => ({
      radiusM: r.radiusM, runeCount: r.runeCount, widthM: r.widthM,
      rotationDegPerSec: reduced ? 0 : r.rotationDegPerSec * scale.rotationScale,
    })),
    fogDensity: arena.fogDensity,
    lightIntensity: arena.lightIntensity * (1 + scale.accentBoost),
  };
}

// 맥동 샘플(결정론): t초 시점 불투명도 배율 0.75~1.
export function samplePulse(raw) {
  const o = snap(raw); if (!o) return { ok: false, errors: ['not-plain-or-accessor'] };
  if (!num(o.pulseHz, 0, LIMITS.outlinePulseHz)) return { ok: false, errors: ['pulseHz'] };
  if (!num(o.tSec, 0, 3600)) return { ok: false, errors: ['tSec'] };
  if (o.pulseHz === 0) return { ok: true, scale: 1 };
  return { ok: true, scale: 0.875 + 0.125 * Math.sin(2 * Math.PI * o.pulseHz * o.tSec) };
}
