// EEE1 — 아즈고라스 보스 아레나 페이즈별 기믹·기둥 엄폐·장판 판정 순수 로직 (v4.8)
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실제 판정·실기기 검증을 대체하지 않는다.
// 보스 정본 ID는 blood_lord(표시 이름 아즈고라스), 완료 기록 boss_defeat:blood_lord는 전투가 남기며 이 모듈은 생성하지 않는다.
export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only', integration: 'not-verified', device: 'not-verified',
});
export const BOSS_ID = 'blood_lord';
export const BOSS_ALIAS = 'azgorath';
export const BOSS_COMPLETION_RECORD = 'boss_defeat:blood_lord';
export const ARENA = Object.freeze({ id: 'abyss_altar_arena', nameKo: '심연 제단 아레나', radiusM: 16, enrageSec: 300, enrageHpPct: 15 });
export const PHASE_THRESHOLDS = Object.freeze([70, 40]); // HP% 이하 진입
export const EVENT_KINDS = Object.freeze(['telegraph', 'pillar_wave', 'summon', 'safe_zone']);
export const TELEGRAPH_SHAPES = Object.freeze(['circle', 'cone', 'line', 'ring', 'cross']);
export const PILLAR_INTERACTIONS = Object.freeze(['none', 'cover_blocks', 'charge_pillar', 'destroy_pillar']);
export const CAPS = Object.freeze({
  damagePctMax: 60, warnSecMin: 0.6, warnSecMax: 3, radiusMMax: 16, angleDegMax: 270,
  cooldownSecMin: 6, cooldownSecMax: 60, pillarHpMax: 5000, posMMax: 64,
});
// 기둥 4개: 동/서/남/북. 엄폐는 intact/cracked 상태에서만 성립한다.
export const PILLARS = Object.freeze([
  Object.freeze({ id: 'pillar_east', nameKo: '동쪽 봉인 기둥', x: 10, y: 0, radiusM: 1.2, maxHp: 3000 }),
  Object.freeze({ id: 'pillar_west', nameKo: '서쪽 봉인 기둥', x: -10, y: 0, radiusM: 1.2, maxHp: 3000 }),
  Object.freeze({ id: 'pillar_north', nameKo: '북쪽 봉인 기둥', x: 0, y: 10, radiusM: 1.2, maxHp: 3000 }),
  Object.freeze({ id: 'pillar_south', nameKo: '남쪽 봉인 기둥', x: 0, y: -10, radiusM: 1.2, maxHp: 3000 }),
]);
export const PILLAR_IDS = Object.freeze(PILLARS.map(p => p.id));

const E = (id, nameKo, phase, kind, shape, warnSec, radiusM, angleDeg, damagePct, cooldownSec, minPillarsAlive, pillarInteraction) =>
  Object.freeze({ id, nameKo, phase, kind, shape, warnSec, radiusM, angleDeg, damagePct, cooldownSec, minPillarsAlive, pillarInteraction });
export const ARENA_EVENTS = Object.freeze([
  E('arena_blood_pool', '피 웅덩이 분출', 1, 'telegraph', 'circle', 1.4, 5, 360, 18, 14, 0, 'none'),
  E('arena_seal_beam', '봉인 광선', 1, 'telegraph', 'line', 1.0, 14, 24, 26, 16, 1, 'cover_blocks'),
  E('arena_pillar_resonance', '기둥 공명', 1, 'pillar_wave', 'ring', 1.6, 6, 360, 14, 24, 2, 'charge_pillar'),
  E('arena_blood_rain', '핏빛 비', 2, 'telegraph', 'circle', 1.6, 7, 360, 22, 18, 0, 'none'),
  E('arena_thorn_ring', '가시 고리', 2, 'telegraph', 'ring', 1.2, 10, 360, 28, 15, 0, 'cover_blocks'),
  E('arena_summon_acolytes', '신도 소환진', 2, 'summon', 'circle', 2.0, 7, 360, 0, 45, 0, 'none'),
  E('arena_abyss_cross', '심연 십자참', 3, 'telegraph', 'cross', 1.5, 13, 90, 40, 20, 0, 'cover_blocks'),
  E('arena_pillar_collapse', '기둥 붕괴 충격파', 3, 'pillar_wave', 'circle', 2.2, 8, 360, 34, 30, 1, 'destroy_pillar'),
  E('arena_final_safe_zone', '봉인 안전지대', 3, 'safe_zone', 'circle', 2.4, 4, 360, 45, 36, 1, 'charge_pillar'),
]);
export const EVENT_IDS = Object.freeze(ARENA_EVENTS.map(e => e.id));
const KIND_SET = new Set(EVENT_KINDS), SHAPE_SET = new Set(TELEGRAPH_SHAPES),
  INTER_SET = new Set(PILLAR_INTERACTIONS), PILLAR_SET = new Set(PILLAR_IDS);

// ---- fail-closed descriptor snapshot (getter 미실행) ----
function isPlain(o) { if (!o || typeof o !== 'object' || Array.isArray(o)) return false; const p = Object.getPrototypeOf(o); return p === Object.prototype || p === null; }
function snap(v, seen = new Set()) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return { ok: true, value: v };
  if (typeof v === 'number') return Number.isFinite(v) ? { ok: true, value: v } : { ok: false };
  if (Array.isArray(v)) {
    if (seen.has(v)) return { ok: false }; seen.add(v);
    if (Object.keys(v).length !== v.length) return { ok: false };
    const out = [];
    for (let i = 0; i < v.length; i++) { const d = Object.getOwnPropertyDescriptor(v, i); if (!d || !('value' in d)) return { ok: false }; const s = snap(d.value, seen); if (!s.ok) return { ok: false }; out.push(s.value); }
    seen.delete(v); return { ok: true, value: out };
  }
  if (isPlain(v)) {
    if (seen.has(v)) return { ok: false }; seen.add(v);
    const out = {};
    for (const k of Object.keys(v)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return { ok: false };
      const d = Object.getOwnPropertyDescriptor(v, k); if (!d || !('value' in d)) return { ok: false };
      const s = snap(d.value, seen); if (!s.ok) return { ok: false }; out[k] = s.value;
    }
    seen.delete(v); return { ok: true, value: out };
  }
  return { ok: false };
}
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const isKo = (v, max) => typeof v === 'string' && v.length >= 1 && v.length <= max && /[가-힣]/.test(v);
const isId = v => typeof v === 'string' && /^[a-z][a-z0-9_]{2,63}$/.test(v);
const fail = error => Object.freeze({ ok: false, error });

export function validateEvent(raw) {
  const s = snap(raw); if (!s.ok) return fail('event-shape');
  const e = s.value;
  if (!isPlain(e) || !isId(e.id) || !isKo(e.nameKo, 24)) return fail('event-identity');
  if (!isInt(e.phase, 1, 3) || !KIND_SET.has(e.kind) || !SHAPE_SET.has(e.shape)) return fail('event-kind');
  if (!isNum(e.warnSec, CAPS.warnSecMin, CAPS.warnSecMax)) return fail('event-warn');
  if (!isNum(e.radiusM, 0.5, CAPS.radiusMMax) || !isNum(e.angleDeg, 1, 360)) return fail('event-geometry');
  if (e.shape === 'cone' && e.angleDeg > CAPS.angleDegMax) return fail('event-cone-angle');
  if (!isInt(e.damagePct, 0, CAPS.damagePctMax)) return fail('event-damage');
  if (e.kind === 'summon' && e.damagePct !== 0) return fail('event-summon-damage');
  if (e.kind !== 'summon' && e.damagePct < 1) return fail('event-damage-min');
  if (!isInt(e.cooldownSec, CAPS.cooldownSecMin, CAPS.cooldownSecMax)) return fail('event-cooldown');
  if (!isInt(e.minPillarsAlive, 0, 4) || !INTER_SET.has(e.pillarInteraction)) return fail('event-pillar');
  // cover_blocks는 엄폐가 선택지라 기둥 0개에서도 발동 가능, charge/destroy는 기둥이 필요
  if ((e.pillarInteraction === 'charge_pillar' || e.pillarInteraction === 'destroy_pillar') && e.minPillarsAlive < 1) return fail('event-pillar-min');
  if (e.kind === 'pillar_wave' && e.pillarInteraction === 'none') return fail('event-pillar-wave');
  return Object.freeze({ ok: true, event: Object.freeze({ ...e }) });
}
export function validateCatalog(raw = ARENA_EVENTS) {
  const s = snap(raw); if (!s.ok || !Array.isArray(s.value)) return fail('catalog-shape');
  const list = s.value;
  if (list.length !== 9) return fail('catalog-count');
  const ids = new Set(), perPhase = [0, 0, 0];
  for (const e of list) {
    const v = validateEvent(e); if (!v.ok) return v;
    if (ids.has(e.id)) return fail('catalog-duplicate');
    ids.add(e.id); perPhase[e.phase - 1]++;
  }
  if (perPhase.some(n => n !== 3)) return fail('catalog-phase-coverage');
  return Object.freeze({ ok: true, count: list.length, perPhase: Object.freeze(perPhase) });
}
export function getEvent(id) {
  if (typeof id !== 'string') return null;
  return ARENA_EVENTS.find(e => e.id === id) || null;
}
export function listEvents(phase) {
  if (phase === undefined) return ARENA_EVENTS;
  if (!isInt(phase, 1, 3)) return Object.freeze([]);
  return Object.freeze(ARENA_EVENTS.filter(e => e.phase === phase));
}
export function phaseForHp(hpPct) {
  if (!isNum(hpPct, 0, 100)) return null;
  if (hpPct <= PHASE_THRESHOLDS[1]) return 3;
  if (hpPct <= PHASE_THRESHOLDS[0]) return 2;
  return 1;
}
export function canonicalBossId(id) {
  if (id === BOSS_ID || id === BOSS_ALIAS) return BOSS_ID;
  return null;
}
// pillars 입력: [{id, hp}] — 등록 기둥 전수·유일, hp 0..maxHp
function checkPillars(raw) {
  const s = snap(raw); if (!s.ok || !Array.isArray(s.value) || s.value.length !== 4) return null;
  const seen = new Set(), out = [];
  for (const p of s.value) {
    if (!isPlain(p) || !PILLAR_SET.has(p.id) || seen.has(p.id)) return null;
    const base = PILLARS.find(b => b.id === p.id);
    if (!isInt(p.hp, 0, base.maxHp)) return null;
    seen.add(p.id);
    out.push(Object.freeze({ ...base, hp: p.hp, state: p.hp === 0 ? 'destroyed' : (p.hp <= base.maxHp / 2 ? 'cracked' : 'intact') }));
  }
  return Object.freeze(out);
}
export function initialPillars() {
  return Object.freeze(PILLARS.map(p => Object.freeze({ id: p.id, hp: p.maxHp })));
}
// 페이즈 전이: 한 프레임 다중 경계도 순서대로 한 번씩. 격노는 선택 — 격파(HP0+정본 기록) 시 격노 없이 종료.
export function planPhaseTransition(raw) {
  const s = snap(raw); if (!s.ok || !isPlain(s.value)) return fail('transition-shape');
  const { prevHpPct, nextHpPct, elapsedSec, records } = s.value;
  if (!isNum(prevHpPct, 0, 100) || !isNum(nextHpPct, 0, 100) || nextHpPct > prevHpPct) return fail('transition-hp');
  if (!isNum(elapsedSec, 0, 3600)) return fail('transition-time');
  if (!Array.isArray(records) || records.some(r => typeof r !== 'string' || r.length > 80)) return fail('transition-records');
  const defeated = nextHpPct === 0 && records.includes(BOSS_COMPLETION_RECORD);
  if (nextHpPct === 0 && !defeated) return fail('defeat-record-missing');
  const from = phaseForHp(prevHpPct), to = phaseForHp(nextHpPct);
  const entered = [];
  for (let p = from + 1; p <= to; p++) entered.push(p);
  const enrage = !defeated && (nextHpPct <= ARENA.enrageHpPct || elapsedSec >= ARENA.enrageSec);
  return Object.freeze({ ok: true, fromPhase: from, toPhase: to, enteredPhases: Object.freeze(entered),
    enrage, defeated, grantsRecord: null });
}
// 아레나 이벤트 계획: 페이즈·기둥 조건 대조, 격노 시 피해 +10%p(상한 클램프)·경고시간 단축 하한 유지
export function planArenaEvent(raw) {
  const s = snap(raw); if (!s.ok || !isPlain(s.value)) return fail('plan-shape');
  const { eventId, hpPct, elapsedSec, pillars } = s.value;
  const ev = getEvent(eventId); if (!ev) return fail('event-unknown');
  if (!isNum(hpPct, 0.01, 100) || !isNum(elapsedSec, 0, 3600)) return fail('plan-input');
  const phase = phaseForHp(hpPct);
  if (ev.phase !== phase) return fail('event-phase-mismatch');
  const ps = checkPillars(pillars); if (!ps) return fail('pillars-invalid');
  const alive = ps.filter(p => p.hp > 0).length;
  if (alive < ev.minPillarsAlive) return fail('pillars-insufficient');
  const enrage = hpPct <= ARENA.enrageHpPct || elapsedSec >= ARENA.enrageSec;
  const damagePct = Math.min(CAPS.damagePctMax, ev.damagePct + (enrage && ev.damagePct > 0 ? 10 : 0));
  const warnSec = Math.max(CAPS.warnSecMin, Math.round((ev.warnSec - (enrage ? 0.2 : 0)) * 10) / 10);
  return Object.freeze({ ok: true, eventId: ev.id, phase, enrage, damagePct, warnSec,
    radiusM: ev.radiusM, shape: ev.shape, cooldownSec: ev.cooldownSec,
    pillarsAlive: alive, pillarInteraction: ev.pillarInteraction });
}
function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }
// 선분 boss->player 가 기둥 원과 교차하는가 (엄폐 판정)
function segmentBlocked(bx, by, px, py, cx, cy, r) {
  const dx = px - bx, dy = py - by, len2 = dx * dx + dy * dy;
  if (len2 === 0) return false;
  let t = ((cx - bx) * dx + (cy - by) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return dist(bx + t * dx, by + t * dy, cx, cy) <= r;
}
// 장판 판정: 기하 포함 여부 + 엄폐(cover_blocks 이벤트만). safe_zone은 안전지대 밖이 피격.
export function judgeTelegraph(raw) {
  const s = snap(raw); if (!s.ok || !isPlain(s.value)) return fail('judge-shape');
  const { eventId, boss, player, facingDeg, pillars } = s.value;
  const ev = getEvent(eventId); if (!ev) return fail('event-unknown');
  const pos = p => isPlain(p) && isNum(p.x, -CAPS.posMMax, CAPS.posMMax) && isNum(p.y, -CAPS.posMMax, CAPS.posMMax);
  if (!pos(boss) || !pos(player) || !isNum(facingDeg, -360, 720)) return fail('judge-pos');
  if (dist(0, 0, player.x, player.y) > ARENA.radiusM) return fail('player-outside-arena');
  const ps = checkPillars(pillars); if (!ps) return fail('pillars-invalid');
  const dx = player.x - boss.x, dy = player.y - boss.y, d = Math.hypot(dx, dy);
  let inside = false;
  if (ev.shape === 'circle') inside = d <= ev.radiusM;
  else if (ev.shape === 'ring') inside = d >= ev.radiusM * 0.55 && d <= ev.radiusM;
  else if (ev.shape === 'cross') inside = d <= ev.radiusM && (Math.abs(dx) <= 1.6 || Math.abs(dy) <= 1.6);
  else if (ev.shape === 'line') {
    const rad = facingDeg * Math.PI / 180, fx = Math.cos(rad), fy = Math.sin(rad);
    const along = dx * fx + dy * fy, perp = Math.abs(-dx * fy + dy * fx);
    inside = along >= 0 && along <= ev.radiusM && perp <= 1.4;
  } else if (ev.shape === 'cone') {
    if (d <= ev.radiusM && d > 0) {
      const rad = facingDeg * Math.PI / 180;
      const cos = (dx * Math.cos(rad) + dy * Math.sin(rad)) / d;
      inside = cos >= Math.cos(ev.angleDeg / 2 * Math.PI / 180);
    } else inside = d === 0;
  }
  let coveredBy = null;
  if (inside && ev.pillarInteraction === 'cover_blocks') {
    const cover = ps.find(p => p.hp > 0 && segmentBlocked(boss.x, boss.y, player.x, player.y, p.x, p.y, p.radiusM)
      && dist(boss.x, boss.y, p.x, p.y) < d);
    if (cover) coveredBy = cover.id;
  }
  const hit = ev.kind === 'safe_zone' ? !inside : (inside && !coveredBy);
  return Object.freeze({ ok: true, eventId: ev.id, inside, coveredBy, hit,
    damagePct: hit ? ev.damagePct : 0 });
}
// 기둥 피격: 파괴 전이는 한 번만, 파괴된 기둥 재피격은 변화 없음(멱등)
export function planPillarHit(raw) {
  const s = snap(raw); if (!s.ok || !isPlain(s.value)) return fail('pillar-hit-shape');
  const { pillarId, pillars, damage } = s.value;
  if (!PILLAR_SET.has(pillarId) || !isInt(damage, 1, CAPS.pillarHpMax)) return fail('pillar-hit-input');
  const ps = checkPillars(pillars); if (!ps) return fail('pillars-invalid');
  const target = ps.find(p => p.id === pillarId);
  if (target.hp === 0) return Object.freeze({ ok: true, pillarId, alreadyDestroyed: true, destroyedNow: false,
    nextPillars: Object.freeze(ps.map(p => Object.freeze({ id: p.id, hp: p.hp }))) });
  const nextHp = Math.max(0, target.hp - damage);
  return Object.freeze({ ok: true, pillarId, alreadyDestroyed: false, destroyedNow: nextHp === 0,
    nextPillars: Object.freeze(ps.map(p => Object.freeze({ id: p.id, hp: p.id === pillarId ? nextHp : p.hp }))) });
}
// 아레나 클리어: 정본 격파 기록이 있을 때만, 기록은 생성하지 않음. 고정 영수증 키 멱등.
export function planArenaClear(raw) {
  const s = snap(raw); if (!s.ok || !isPlain(s.value)) return fail('clear-shape');
  const { bossId, records, claimedReceiptIds } = s.value;
  if (canonicalBossId(bossId) !== BOSS_ID) return fail('boss-unknown');
  if (!Array.isArray(records) || records.some(r => typeof r !== 'string' || r.length > 80)) return fail('clear-records');
  if (!Array.isArray(claimedReceiptIds) || claimedReceiptIds.some(r => typeof r !== 'string' || r.length > 80)) return fail('clear-receipts');
  if (!records.includes(BOSS_COMPLETION_RECORD)) return fail('defeat-record-missing');
  const receiptId = 'arena_clear:' + BOSS_ID;
  const duplicate = claimedReceiptIds.includes(receiptId);
  return Object.freeze({ ok: true, bossId: BOSS_ID, receiptId, duplicate,
    act2Unlocked: true, grantsRecord: null,
    atomicSave: Object.freeze(['records', 'claimedReceiptIds']) });
}
