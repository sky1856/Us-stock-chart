// projectile_pool3d.js — 《다크 솔트》 Batch 5 직업별 3D 투사체 비주얼 풀(40슬롯).
// 궁수 3D 화살(멀티샷 부채꼴) · 화염 마법사 파이어볼(불씨 꼬리 + 폭발) · 메테오 · 암살자 회전 독단검(잔상) · 전사 검기 파동.
// 순수 3D 연출 전용: Math.random 없음(인자로 받은 시드 rng만), DOM 없음. THREE는 인자로 주입.
export function createProjectilePool3D(THREE, parent, opts = {}) {
  const TOTAL = 40;
  const rng = typeof opts.rng === 'function' ? opts.rng : (() => 0.5);
  const onExplode = typeof opts.onExplode === 'function' ? opts.onExplode : (() => {});
  const pool = [];
  const trails = [];
  const rings = [];
  const GEO = {
    shaft: new THREE.CylinderGeometry(0.026, 0.026, 0.9, 5),
    tip: new THREE.ConeGeometry(0.075, 0.24, 5),
    fletch: new THREE.PlaneGeometry(0.07, 0.22),
    ball: new THREE.SphereGeometry(0.2, 10, 8),
    rock: new THREE.IcosahedronGeometry(0.42, 0),
    blade: new THREE.ConeGeometry(0.09, 0.62, 4),
    trail: new THREE.SphereGeometry(0.085, 6, 5),
    ring: new THREE.RingGeometry(0.55, 0.75, 26),
    arc: new THREE.RingGeometry(0.9, 1.35, 20, 1, -0.95, 1.9),
    glowPlane: new THREE.PlaneGeometry(1, 1),
  };
  const MAT_CACHE = new Map();
  function mat(color, additive = true, opacity = 1) {
    const key = color + '|' + additive + '|' + opacity;
    if (!MAT_CACHE.has(key)) {
      MAT_CACHE.set(key, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: !additive, side: THREE.DoubleSide }));
    }
    return MAT_CACHE.get(key);
  }
  for (let i = 0; i < TOTAL; i += 1) pool.push({ idx: i, active: false, kind: null, mesh: null, t: 0, ttl: 1, x: 0, y: 1.4, z: 0, vx: 0, vy: 0, vz: 0, rot: 0, spin: 0, size: 1, color: 0xffffff, trailT: 0, data: null, exploded: false });
  for (let i = 0; i < 64; i += 1) { const m = new THREE.Mesh(GEO.trail, mat(0xff8a2a, true, 0.85)); m.visible = false; parent.add(m); trails.push({ m, life: 0, ttl: 0, scale: 1 }); }
  for (let i = 0; i < 14; i += 1) { const m = new THREE.Mesh(GEO.ring, mat(0xffb050, true, 0.9)); m.rotation.x = -Math.PI / 2; m.visible = false; parent.add(m); rings.push({ m, life: 0, ttl: 0, scale: 1, grow: 2.4 }); }

  function acquire() {
    for (let i = 0; i < TOTAL; i += 1) if (!pool[i].active) return pool[i];
    // 가득 차면 가장 오래된 슬롯 재사용(풀 40 고정)
    let oldest = pool[0];
    for (const s of pool) if (s.t / Math.max(0.001, s.ttl) > oldest.t / Math.max(0.001, oldest.ttl)) oldest = s;
    release(oldest);
    return oldest;
  }
  function release(slot) {
    if (slot.mesh && slot.mesh.parent) slot.mesh.parent.remove(slot.mesh);
    slot.mesh = null; slot.active = false; slot.kind = null; slot.data = null; slot.exploded = false;
  }
  function spawnTrail(x, y, z, color, scale = 1, ttl = 0.32) {
    for (const t of trails) {
      if (t.life > 0) continue;
      t.life = ttl; t.ttl = ttl; t.scale = scale;
      t.m.material = mat(color, true, 0.85);
      t.m.position.set(x, y, z); t.m.scale.setScalar(scale); t.m.visible = true;
      return;
    }
  }
  function spawnRing(x, z, color, scale = 1, ttl = 0.4) {
    for (const r of rings) {
      if (r.life > 0) continue;
      r.life = ttl; r.ttl = ttl; r.scale = scale; r.grow = 2.4;
      r.m.material = mat(color, true, 0.9);
      r.m.position.set(x, 0.09, z); r.m.scale.setScalar(scale); r.m.visible = true;
      return;
    }
  }

  function buildMesh(kind, color, size) {
    const g = new THREE.Group();
    if (kind === 'arrow') {
      const shaft = new THREE.Mesh(GEO.shaft, mat(0xe2c48a, false, 1)); shaft.rotation.x = Math.PI / 2; g.add(shaft);
      const tip = new THREE.Mesh(GEO.tip, mat(color, true, 1)); tip.rotation.x = Math.PI / 2; tip.position.z = 0.52; g.add(tip);
      for (const sx of [-0.05, 0.05]) { const f = new THREE.Mesh(GEO.fletch, mat(0xd8e8c0, false, 1)); f.position.set(sx, 0, -0.38); g.add(f); }
    } else if (kind === 'fireball') {
      const core = new THREE.Mesh(GEO.ball, mat(0xffd27a, true, 1)); core.scale.setScalar(1.15 * size); g.add(core);
      const shell = new THREE.Mesh(GEO.ball, mat(color, true, 0.55)); shell.scale.setScalar(1.85 * size); g.add(shell);
    } else if (kind === 'meteor') {
      const rock = new THREE.Mesh(GEO.rock, mat(0x3a2218, false, 1)); rock.scale.set(1.5 * size, 1.5 * size, 3.2 * size); g.add(rock);
      const fire = new THREE.Mesh(GEO.ball, mat(color, true, 0.8)); fire.scale.setScalar(3.2 * size); g.add(fire);
    } else if (kind === 'dagger') {
      const dir = new THREE.Mesh(GEO.blade, mat(color, true, 1)); dir.rotation.x = Math.PI / 2; dir.position.z = 0.25; g.add(dir);
      const hilt = new THREE.Mesh(GEO.blade, mat(0x3a2a4a, false, 1)); hilt.rotation.x = -Math.PI / 2; hilt.scale.set(0.6, 0.45, 0.6); hilt.position.z = -0.32; g.add(hilt);
    } else if (kind === 'wave') {
      const arc = new THREE.Mesh(GEO.arc, mat(color, true, 0.9)); arc.rotation.x = -Math.PI / 2; g.add(arc);
      const arc2 = new THREE.Mesh(GEO.arc, mat(0xffffff, true, 0.45)); arc2.rotation.x = -Math.PI / 2; arc2.scale.setScalar(0.82); g.add(arc2);
    }
    return g;
  }

  /** 파라미터: { kind, x, z, dx, dz, speed, ttl, height, color, size, angle, y, impactRadius } */
  function fire(p = {}) {
    const kind = p.kind || 'arrow';
    const slot = acquire();
    const size = p.size == null ? 1 : p.size;
    slot.kind = kind; slot.t = 0; slot.ttl = p.ttl == null ? 0.8 : p.ttl;
    slot.x = p.x == null ? 0 : p.x; slot.z = p.z == null ? 0 : p.z;
    slot.y = p.y == null ? (kind === 'wave' ? 1.0 : kind === 'dagger' ? 1.35 : 1.45) : p.y;
    const ang = p.angle != null ? p.angle : Math.atan2(p.dx || 0, p.dz || 1);
    const speed = p.speed == null ? 26 : p.speed;
    slot.vx = Math.sin(ang) * speed; slot.vz = Math.cos(ang) * speed; slot.vy = p.vy || 0;
    slot.size = size; slot.color = p.color == null ? 0xa8f07a : p.color;
    slot.spin = kind === 'dagger' ? 17 : kind === 'meteor' ? 4 : 0;
    slot.rot = ang; slot.trailT = 0; slot.exploded = false;
    slot.data = { impactRadius: p.impactRadius || 0, tx: p.tx, tz: p.tz, vy0: slot.vy };
    const mesh = buildMesh(kind, slot.color, size);
    mesh.position.set(slot.x, slot.y, slot.z);
    mesh.rotation.y = ang;
    parent.add(mesh);
    slot.mesh = mesh; slot.active = true;
    return slot.idx;
  }

  function update(dt) {
    for (const s of pool) {
      if (!s.active) continue;
      s.t += dt;
      const k = s.t / Math.max(0.001, s.ttl);
      if (s.kind === 'meteor') {
        // 낙하: 시작(높이 14) → 목표(tx,tz)로 가속
        const tx = s.data && s.data.tx != null ? s.data.tx : s.x + s.vx;
        const tz = s.data && s.data.tz != null ? s.data.tz : s.z + s.vz;
        const px = tx, pz = tz;
        s.x = px; s.z = pz;
        s.y = 14 * (1 - k) * (1 - k) + 0.3;
        if (s.mesh) { s.mesh.position.set(s.x, s.y, s.z); s.mesh.rotation.y += dt * s.spin; s.mesh.rotation.x = 0.5; }
        if (k > 0.35) spawnTrail(s.x + (rng() - 0.5) * 0.5, s.y + 0.4, s.z + (rng() - 0.5) * 0.5, 0xff7a1a, 2.2 + rng() * 1.2, 0.36);
        if (k >= 1) { if (!s.exploded) { s.exploded = true; spawnRing(s.x, s.z, 0xff6a1a, 3.0, 0.5); onExplode('meteor', s.x, s.y, s.z, s.data); } release(s); }
        continue;
      }
      s.x += s.vx * dt; s.z += s.vz * dt; s.y += (s.vy || 0) * dt;
      if (s.kind === 'fireball') { s.vy -= 1.6 * dt; }
      if (s.mesh) {
        s.mesh.position.set(s.x, s.y, s.z);
        if (s.kind === 'dagger') { s.mesh.rotation.z += dt * s.spin; s.mesh.rotation.y = s.rot; }
        else if (s.kind === 'wave') { s.mesh.rotation.y = s.rot; const sc = 0.8 + k * 1.15; s.mesh.scale.set(sc, sc, sc); s.mesh.children.forEach((c) => { c.material.opacity = Math.max(0, 0.9 * (1 - k)); }); }
        else if (s.kind === 'fireball') { const sc = 1 + Math.sin(s.t * 30) * 0.08; s.mesh.scale.setScalar(sc); }
        else if (s.kind === 'arrow') { s.mesh.rotation.z = Math.atan2(s.vy || 0, Math.hypot(s.vx, s.vz)) * 0.35; }
      }
      // 꼬리/잔상
      s.trailT += dt;
      if (s.kind === 'fireball' && s.trailT > 0.025) { s.trailT = 0; spawnTrail(s.x, s.y + (rng() - 0.5) * 0.12, s.z, rng() < 0.5 ? 0xff8a2a : 0xffc24a, 0.95 + rng() * 0.5, 0.3); }
      else if (s.kind === 'dagger' && s.trailT > 0.035) { s.trailT = 0; spawnTrail(s.x, s.y, s.z, 0x9a5cff, 0.85, 0.26); }
      else if (s.kind === 'arrow' && s.trailT > 0.03) { s.trailT = 0; spawnTrail(s.x, s.y, s.z, s.color, 0.42, 0.12); }
      else if (s.kind === 'wave' && s.trailT > 0.04) { s.trailT = 0; spawnTrail(s.x, 0.3, s.z, s.color, 0.7, 0.2); }
      if (k >= 1) {
        if (s.kind === 'fireball') { spawnRing(s.x, s.z, s.color || 0xff6a1a, 1.25 + (s.data && s.data.impactRadius ? s.data.impactRadius * 0.35 : 0), 0.35); onExplode('fireball', s.x, s.y, s.z, s.data); }
        release(s);
      }
    }
    for (const t of trails) {
      if (t.life <= 0) continue;
      t.life -= dt;
      if (t.life <= 0) { t.m.visible = false; continue; }
      const k = t.life / t.ttl;
      t.m.scale.setScalar(t.scale * (0.35 + k * 0.75));
      if (t.m.material && t.m.material.opacity !== undefined) t.m.material.opacity = 0.85 * k; // 공유 재질이므로 시각적 감쇠는 스케일 위주
      t.m.position.y += dt * 0.25;
    }
    for (const r of rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) { r.m.visible = false; continue; }
      const k = 1 - r.life / r.ttl;
      r.m.scale.setScalar(r.scale * (0.5 + k * 1.6));
    }
  }

  function clear() { for (const s of pool) if (s.active) release(s); for (const t of trails) { t.life = 0; t.m.visible = false; } for (const r of rings) { r.life = 0; r.m.visible = false; } }
  function stats() { let active = 0; const kinds = {}; for (const s of pool) if (s.active) { active += 1; kinds[s.kind] = (kinds[s.kind] || 0) + 1; } return { total: TOTAL, active, kinds, trails: trails.filter((t) => t.life > 0).length }; }
  return { pool, fire, update, clear, stats, TOTAL, dispose() { clear(); for (const k of Object.keys(GEO)) GEO[k].dispose(); for (const m of MAT_CACHE.values()) m.dispose(); MAT_CACHE.clear(); } };
}
export default createProjectilePool3D;
