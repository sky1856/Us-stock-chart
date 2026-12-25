// physics3d.js — 《다크 솔트》 경량 2.5D 물리 엔진 (순수 모듈 · DOM/전역 난수 없음).
// 캐릭터·몬스터·AI 유저·벽/기둥 간 원형/AABB 충돌 밀어내기, 공격 넉백(속도 임펄스),
// 전리품·투사체 바운스 물리를 한 곳에서 담당한다. 좌표는 XZ 평면, Y는 높이(바운스 전용).
// 모든 함수는 입력 객체를 바꾸지 않고 새 객체를 반환하거나, 명시된 mutable 본체(body)만 갱신한다.
// 엔진(dungeon3d.js)은 매 프레임 이 모듈의 결과를 그대로 적용한다.

export const PHYSICS_VERSION = 1;
export const DEFAULT_WORLD_DAMPING = 7.5;
export const DEFAULT_GROUND_Y = 0;
export const DEFAULT_GRAVITY = 22;

const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/* ── 월드 구성 ─────────────────────────────────────────────── */
/** 원형 장애물({x,z,r})과 AABB 벽({x,z,hx,hz} 또는 {minX,maxX,minZ,maxZ}) · 회전 박스(OBB: {x,z,hx,hz,ry|rotationY|rot})으로 월드를 만든다. */
export function buildWorld({ bounds = { x: 10, z: 10 }, obstacles = [], aabbs = [], obbs = [] } = {}) {
  const bx = Math.max(0.1, num(bounds && bounds.x, 10));
  const bz = Math.max(0.1, num(bounds && bounds.z, 10));
  const circles = [];
  for (const o of Array.isArray(obstacles) ? obstacles : []) {
    if (!o || !Number.isFinite(num(o.x, NaN)) || !Number.isFinite(num(o.z, NaN))) continue;
    const r = Math.max(0, num(o.r, 0));
    if (r <= 0) continue;
    circles.push(Object.freeze({ x: num(o.x), z: num(o.z), r }));
  }
  const boxes = [];
  const oriented = [];
  const pushBox = (b) => {
    if (!b || typeof b !== 'object') return;
    if (Number.isFinite(b.hx) && Number.isFinite(b.hz) && (b.ry !== undefined || b.rotationY !== undefined || b.rot !== undefined)) {
      const hx = Math.max(0, num(b.hx)); const hz = Math.max(0, num(b.hz));
      const ry = num(b.ry !== undefined ? b.ry : (b.rotationY !== undefined ? b.rotationY : b.rot), 0);
      if (hx > 0 && hz > 0 && Number.isFinite(ry)) oriented.push(Object.freeze({ x: num(b.x), z: num(b.z), hx, hz, ry, cos: Math.cos(ry), sin: Math.sin(ry) }));
      return;
    }
    let minX, maxX, minZ, maxZ;
    if (Number.isFinite(b.minX) && Number.isFinite(b.maxX) && Number.isFinite(b.minZ) && Number.isFinite(b.maxZ)) {
      minX = num(b.minX); maxX = num(b.maxX); minZ = num(b.minZ); maxZ = num(b.maxZ);
    } else {
      const hx = Math.max(0, num(b.hx ?? b.w / 2 ?? 0));
      const hz = Math.max(0, num(b.hz ?? b.d / 2 ?? 0));
      const cx = num(b.x), cz = num(b.z);
      minX = cx - hx; maxX = cx + hx; minZ = cz - hz; maxZ = cz + hz;
    }
    if (maxX <= minX || maxZ <= minZ) return;
    boxes.push(Object.freeze({ minX, maxX, minZ, maxZ }));
  };
  for (const b of Array.isArray(aabbs) ? aabbs : []) pushBox(b);
  for (const b of Array.isArray(obbs) ? obbs : []) pushBox(b);
  return Object.freeze({ bounds: Object.freeze({ x: bx, z: bz }), obstacles: Object.freeze(circles), aabbs: Object.freeze(boxes), obbs: Object.freeze(oriented) });
}

/* ── 기본 충돌 판정 ────────────────────────────────────────── */
/** 원형 본체를 아레나 경계 안으로 클램프. 반환 {x,z,hit}. */
export function resolveArenaBounds(body, bounds, radius = undefined) {
  const r = Math.max(0, num(radius, num(body && body.radius, 0)));
  const bx = Math.max(0, num(bounds && bounds.x, 10) - r);
  const bz = Math.max(0, num(bounds && bounds.z, 10) - r);
  const x0 = num(body && body.x), z0 = num(body && body.z);
  const x = clamp(x0, -bx, bx);
  const z = clamp(z0, -bz, bz);
  return { x, z, hit: x !== x0 || z !== z0 };
}

/** 원형 본체를 원형 장애물 밖으로 밀어낸다(겹치면 가장 짧은 탈출 벡터). */
export function resolveCircleObstacles(body, obstacles, radius = undefined) {
  let x = num(body && body.x), z = num(body && body.z);
  const r = Math.max(0, num(radius, num(body && body.radius, 0)));
  let hit = false;
  for (const o of Array.isArray(obstacles) ? obstacles : []) {
    if (!o) continue;
    const min = r + num(o.r, 0);
    let dx = x - num(o.x), dz = z - num(o.z);
    let d = Math.hypot(dx, dz);
    if (d >= min) continue;
    hit = true;
    if (d < 1e-6) { dx = 1; dz = 0; d = 1; }
    const push = min - Math.hypot(x - num(o.x), z - num(o.z));
    x += (dx / d) * push; z += (dz / d) * push;
  }
  return { x, z, hit };
}

/** 원형 본체를 AABB 상자 밖으로 밀어낸다(최소 침투 축 선택). 상자 내부에 완전히 들어간 경우 가장 가까운 면으로. */
export function resolveCircleAabb(body, box) {
  let x = num(body && body.x), z = num(body && body.z);
  const r = Math.max(0, num(body && body.radius, 0));
  if (!box) return { x, z, hit: false };
  const minX = num(box.minX), maxX = num(box.maxX), minZ = num(box.minZ), maxZ = num(box.maxZ);
  const nx = clamp(x, minX, maxX), nz = clamp(z, minZ, maxZ);
  const dx = x - nx, dz = z - nz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) {
    // 상자 안이면서 반지름 밖인 경우(내부)도 검사
    if (!(x > minX && x < maxX && z > minZ && z < maxZ)) return { x, z, hit: false };
  }
  let px = 0, pz = 0;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    const push = r - d;
    px = (dx / d) * push; pz = (dz / d) * push;
  } else {
    // 중심이 상자 안 — 가장 가까운 면으로 탈출
    const left = x - minX, right = maxX - x, top = z - minZ, bottom = maxZ - z;
    const m = Math.min(left, right, top, bottom);
    if (m === left) px = -(left + r); else if (m === right) px = right + r;
    else if (m === top) pz = -(top + r); else pz = bottom + r;
  }
  return { x: x + px, z: z + pz, hit: true };
}

/** 원형 본체를 회전 박스(OBB) 밖으로 밀어낸다(로컬 좌표계에서 AABB 최소 침투 축 선택 후 월드로 복원). */
export function resolveCircleObb(body, obb) {
  let x = num(body && body.x), z = num(body && body.z);
  const r = Math.max(0, num(body && body.radius, 0));
  if (!obb || typeof obb !== 'object') return { x, z, hit: false };
  const hx = num(obb.hx), hz = num(obb.hz);
  if (!(hx > 0) || !(hz > 0)) return { x, z, hit: false };
  const ry = num(obb.ry, 0);
  const c = Math.cos(ry), s = Math.sin(ry);
  const dx = x - num(obb.x), dz = z - num(obb.z);
  // 월드 → 박스 로컬 (three.js rotation.y 와 동일 규약: wx = lx*cos + lz*sin, wz = -lx*sin + lz*cos)
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const nx = clamp(lx, -hx, hx), nz = clamp(lz, -hz, hz);
  const ex = lx - nx, ez = lz - nz;
  const d2 = ex * ex + ez * ez;
  let ox = 0, oz = 0;
  const inside = !(d2 > 1e-9) && lx > -hx && lx < hx && lz > -hz && lz < hz;
  if (d2 >= r * r && !inside) return { x, z, hit: false };
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    const push = r - d;
    ox = (ex / d) * push; oz = (ez / d) * push;
  } else {
    const left = lx + hx, right = hx - lx, top = lz + hz, bottom = hz - lz;
    const m = Math.min(left, right, top, bottom);
    if (m === left) ox = -(left + r); else if (m === right) ox = right + r;
    else if (m === top) oz = -(top + r); else oz = bottom + r;
  }
  // 박스 로컬 → 월드 (역변환: dx = lx*c + lz*s, dz = -lx*s + lz*c)
  x += ox * c + oz * s;
  z += -ox * s + oz * c;
  return { x, z, hit: true };
}

/** 원형 본체를 월드(경계 + 원형 장애물 + AABB + OBB) 전부에 대해 해결. 반환 {x,z,hit}. */
export function resolveActorWorld(body, world, radius = undefined) {
  let x = num(body && body.x), z = num(body && body.z);
  const r = Math.max(0, num(radius, num(body && body.radius, 0)));
  let hit = false;
  const w = world || {};
  for (const box of w.aabbs || []) {
    const res = resolveCircleAabb({ x, z, radius: r }, box);
    if (res.hit) { x = res.x; z = res.z; hit = true; }
  }
  for (const obb of w.obbs || []) {
    const res = resolveCircleObb({ x, z, radius: r }, obb);
    if (res.hit) { x = res.x; z = res.z; hit = true; }
  }
  const cir = resolveCircleObstacles({ x, z, radius: r }, w.obstacles || [], r);
  if (cir.hit) { x = cir.x; z = cir.z; hit = true; }
  const bounds = resolveArenaBounds({ x, z, radius: r }, w.bounds || { x: 10, z: 10 }, r);
  if (bounds.hit) { x = bounds.x; z = bounds.z; hit = true; }
  return { x, z, hit };
}

/** 두 원형 본체의 겹침을 질량비(기본 동일)로 분리. 반환 {a:{x,z}, b:{x,z}, hit}. */
export function resolvePair(a, b, opts = {}) {
  const ra = Math.max(0, num(a && a.radius, 0));
  const rb = Math.max(0, num(b && b.radius, 0));
  const ax = num(a && a.x), az = num(a && a.z), bx = num(b && b.x), bz = num(b && b.z);
  const dx = ax - bx, dz = az - bz;
  const min = ra + rb;
  const d = Math.hypot(dx, dz);
  if (d >= min || min <= 0) return { a: { x: ax, z: az }, b: { x: bx, z: bz }, hit: false };
  let nx = dx, nz = dz;
  if (d < 1e-6) { nx = 1; nz = 0; }
  else { nx /= d; nz /= d; }
  const overlap = min - (d < 1e-6 ? 0 : d);
  const aStatic = a && a.static === true;
  const bStatic = b && b.static === true;
  let wa = 0.5, wb = 0.5;
  if (aStatic && bStatic) { wa = 0; wb = 0; } else if (aStatic) { wa = 0; wb = 1; } else if (bStatic) { wa = 1; wb = 0; }
  const ka = num(opts.weightA, num(a && a.pushWeight, 1));
  const kb = num(opts.weightB, num(b && b.pushWeight, 1));
  const total = ka + kb || 1;
  const fa = (wa === 0 ? 0 : (ka / total)) * 2 * overlap * wa;
  const fb = (wb === 0 ? 0 : (kb / total)) * 2 * overlap * wb;
  return {
    a: { x: ax + nx * fa, z: az + nz * fa },
    b: { x: bx - nx * fb, z: bz - nz * fb },
    hit: true,
  };
}

/** 동적 본체 배열(같은 id/참조 제외)을 서로 밀어내고 월드와도 해결한다. 본체는 {x,z,radius}를 가진 mutable 객체. */
export function resolveBodies(bodies, world, opts = {}) {
  const list = (Array.isArray(bodies) ? bodies : []).filter((b) => b && b.alive !== false && b.solid !== false);
  const iterations = Math.max(1, Math.min(4, Math.floor(num(opts.iterations, 1))));
  let pairs = 0;
  for (let it = 0; it < iterations; it += 1) {
    for (let i = 0; i < list.length; i += 1) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j += 1) {
        const b = list[j];
        if (opts.skip && opts.skip(a, b)) continue;
        const res = resolvePair(a, b);
        if (!res.hit) continue;
        pairs += 1;
        if (!a.static) { a.x = res.a.x; a.z = res.a.z; }
        if (!b.static) { b.x = res.b.x; b.z = res.b.z; }
      }
    }
    for (const b of list) {
      if (b.static) continue;
      const res = resolveActorWorld(b, world, b.radius);
      if (res.hit) { b.x = res.x; b.z = res.z; }
    }
  }
  return { pairs, count: list.length };
}

/* ── 넉백·속도 임펄스 ─────────────────────────────────────── */
/** 공격 방향(dirX,dirZ)으로 속도 임펄스 부여. dir이 0이면 무시. body.vx/vz를 증가시킨다. */
export function applyKnockback(body, dirX, dirZ, impulse = 4) {
  if (!body) return { vx: 0, vz: 0 };
  const n = Math.hypot(num(dirX), num(dirZ));
  const k = Math.max(0, num(impulse, 0));
  if (n < 1e-6 || k <= 0) return { vx: num(body.vx), vz: num(body.vz) };
  body.vx = num(body.vx) + (dirX / n) * k;
  body.vz = num(body.vz) + (dirZ / n) * k;
  if (body.knockT != null) body.knockT = Math.max(body.knockT, 0.12);
  return { vx: body.vx, vz: body.vz };
}

/** 속도(vx,vz)를 위치에 적분하고 지수 감쇠. 반환 이동 거리. */
export function integrateBody(body, dt, damping = DEFAULT_WORLD_DAMPING) {
  if (!body) return 0;
  const d = Math.max(0.0001, num(dt, 0.016));
  const vx = num(body.vx), vz = num(body.vz);
  const speed = Math.hypot(vx, vz);
  if (speed < 0.005) { body.vx = 0; body.vz = 0; return 0; }
  const stepX = vx * d, stepZ = vz * d;
  body.x = num(body.x) + stepX; body.z = num(body.z) + stepZ;
  const decay = Math.pow(0.015, d * (Math.max(0.1, num(damping, DEFAULT_WORLD_DAMPING)) / 8));
  body.vx = vx * decay; body.vz = vz * decay;
  return Math.hypot(stepX, stepZ);
}

/* ── 전리품 바운스 ─────────────────────────────────────────── */
/** 바닥에 떨어진 전리품(빛기둥 오브젝트)의 초기 포물선 상태. */
export function spawnLootBounce(loot, opts = {}) {
  if (!loot) return null;
  loot.y = num(opts.y, 0.9);
  loot.vy = num(opts.vy, 2.6);
  loot.vx = num(opts.vx, 0);
  loot.vz = num(opts.vz, 0);
  loot.bounces = 0;
  loot.rest = false;
  return loot;
}

/**
 * 전리품 1개를 한 프레임 진행(중력 + 바닥 반발 + 감속). 반환 {y, vy, bounced, rest}.
 * loot: {y,vy,vx,vz,x,z,bounces,rest}. ground: 바닥 높이(기본 0). restitution: 반발계수(기본 0.42).
 */
export function stepLootBounce(loot, dt, opts = {}) {
  if (!loot) return { y: 0, vy: 0, bounced: false, rest: true };
  if (loot.rest) { loot.y = num(opts.ground, DEFAULT_GROUND_Y); loot.vy = 0; return { y: loot.y, vy: 0, bounced: false, rest: true }; }
  const d = Math.max(0.0001, num(dt, 0.016));
  const g = num(opts.gravity, DEFAULT_GRAVITY);
  const ground = num(opts.ground, DEFAULT_GROUND_Y);
  const restitution = clamp(num(opts.restitution, 0.42), 0.05, 0.9);
  const stopVy = num(opts.stopVy, 0.55);
  loot.vy -= g * d;
  loot.y += loot.vy * d;
  loot.x = num(loot.x) + num(loot.vx) * d;
  loot.z = num(loot.z) + num(loot.vz) * d;
  let bounced = false;
  if (loot.y <= ground) {
    loot.y = ground;
    if (Math.abs(loot.vy) > stopVy && num(loot.bounces) < num(opts.maxBounces, 4)) {
      loot.vy = -loot.vy * restitution;
      loot.vx = num(loot.vx) * 0.62; loot.vz = num(loot.vz) * 0.62;
      loot.bounces = num(loot.bounces) + 1;
      bounced = true;
    } else {
      loot.vy = 0; loot.vx = 0; loot.vz = 0; loot.rest = true;
    }
  }
  return { y: loot.y, vy: loot.vy, bounced, rest: !!loot.rest };
}

/* ── 투사체 바운스 ─────────────────────────────────────────── */
/**
 * 투사체 1개 진행: 등속 이동 + 중력(옵션) + 바닥/아레나 벽 반사.
 * p: {x,y,z,vx,vy,vz,bounces}. 반환 {x,y,z, bouncedGround, bouncedWall, landed}.
 */
export function stepProjectile(p, dt, opts = {}) {
  if (!p) return { x: 0, y: 0, z: 0, bouncedGround: false, bouncedWall: false, landed: false };
  const d = Math.max(0.0001, num(dt, 0.016));
  const g = num(opts.gravity, 0);
  const ground = num(opts.ground, 0);
  const restitution = clamp(num(opts.restitution, 0.5), 0.05, 0.95);
  const bounds = opts.bounds || null;
  const radius = Math.max(0, num(opts.radius, 0.08));
  if (g) p.vy = num(p.vy) + -g * d;
  p.x = num(p.x) + num(p.vx) * d;
  p.y = num(p.y) + num(p.vy) * d;
  p.z = num(p.z) + num(p.vz) * d;
  let bouncedGround = false, bouncedWall = false;
  if (p.y <= ground) {
    p.y = ground;
    if (Math.abs(num(p.vy)) > 0.6 && num(p.bounces) < num(opts.maxBounces, 3)) {
      p.vy = -num(p.vy) * restitution;
      p.vx = num(p.vx) * 0.7; p.vz = num(p.vz) * 0.7;
      p.bounces = num(p.bounces) + 1;
      bouncedGround = true;
    } else {
      p.vy = 0; p.landed = true;
    }
  }
  if (bounds) {
    const bx = Math.max(0, num(bounds.x, 10) - radius), bz = Math.max(0, num(bounds.z, 10) - radius);
    if (p.x < -bx) { p.x = -bx; p.vx = Math.abs(num(p.vx)) * restitution; bouncedWall = true; }
    else if (p.x > bx) { p.x = bx; p.vx = -Math.abs(num(p.vx)) * restitution; bouncedWall = true; }
    if (p.z < -bz) { p.z = -bz; p.vz = Math.abs(num(p.vz)) * restitution; bouncedWall = true; }
    else if (p.z > bz) { p.z = bz; p.vz = -Math.abs(num(p.vz)) * restitution; bouncedWall = true; }
  }
  return { x: p.x, y: p.y, z: p.z, bouncedGround, bouncedWall, landed: !!p.landed };
}

/** 원-선분(또는 원-원) 근접 판정 — 투사체-본체 충돌 검사 도우미. */
export function circleOverlap(a, b) {
  const r = num(a && a.radius, 0) + num(b && b.radius, 0);
  const dx = num(a && a.x) - num(b && b.x), dz = num(a && a.z) - num(b && b.z);
  return dx * dx + dz * dz <= r * r;
}
