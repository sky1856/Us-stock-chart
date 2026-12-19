/* 다크초코 3D 엔진 v4 — self-built 3D motion: Idle / Run / Attack + 3D slash VFX controller */
'use strict';

const ANIM = {
  durations: { idle: 4.0, run: 0.62, attack: 1.05 }
};
ANIM.DUR = {
  warrior: { idle: 4.0, run: 0.62, attack: 1.05 },
  archer: { idle: 4.0, run: 0.62, attack: 1.36 },
  mage: { idle: 4.0, run: 0.62, attack: 1.28 },
  assassin: { idle: 4.0, run: 0.62, attack: 0.82 },
  fwarrior: { idle: 4.0, run: 0.62, attack: 1.05 },
  farcher: { idle: 4.0, run: 0.62, attack: 1.36 },
  fmage: { idle: 4.0, run: 0.62, attack: 1.28 },
  fassassin: { idle: 4.0, run: 0.62, attack: 0.82 }
};
/* female presets ('f'+base) share the base class motion grammar */
ANIM.baseClass = function (cls) {
  return (cls && cls.charAt(0) === 'f' && ANIM.DUR[cls.slice(1)]) ? cls.slice(1) : (cls || 'warrior');
};
ANIM.durFor = function (cls) { return ANIM.DUR[cls] || ANIM.DUR[ANIM.baseClass(cls)] || ANIM.DUR.warrior; };

/* piecewise track with smooth easing: pts = [[t,v],...] ascending t */
function track(t, pts) {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i][0]) {
      const a = pts[i - 1], b = pts[i];
      const f = (t - a[0]) / (b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * (f * f * (3 - 2 * f));
    }
  }
  return pts[pts.length - 1][1];
}

ANIM.apply = function (rig, name, t, cls) {
  const B = rig.nodes, RE = rig.restEuler;
  cls = cls || (rig && rig.cls) || 'warrior';
  // reset every joint to rest
  for (let i = 0; i < CHAR.JOINTS.length; i++) {
    const n = CHAR.JOINTS[i][0];
    const e = RE[n];
    B[n].rotation.set(e[0], e[1], e[2]);
  }
  B.Pelvis.position.set(0, 0.955, 0);
  if (name === 'idle') { ANIM.poseIdle(B, RE, t); if (ANIM.tweak) ANIM.tweak(cls, B, RE, 'idle', t); }
  else if (name === 'run') { ANIM.poseRun(B, RE, t); if (ANIM.tweak) ANIM.tweak(cls, B, RE, 'run', t); }
  else if (name === 'attack') {
    const base = ANIM.baseClass(cls);
    const fn = ANIM['poseAttack_' + base] || ANIM.poseAttack;
    /* attack timelines are authored over the normalized 0..1 window scaled to the class attack duration */
    const dur = ANIM.durFor(cls).attack || 1.0;
    fn(B, RE, clamp(t / dur, 0, 1));
  }
};

ANIM.poseIdle = function (B, RE, t) {
  const w = TAU / 4.0;
  const b = Math.sin(w * t);                    // breath
  const s2 = Math.sin(w * t * 0.5 + 0.4);      // slow sway
  function set(name, dx, dy, dz) {
    const e = RE[name];
    B[name].rotation.set(e[0] + (dx || 0), e[1] + (dy || 0), e[2] + (dz || 0));
  }
  B.Pelvis.position.set(0.004 * s2, 0.955 - 0.004 + 0.004 * b, 0);
  set('Pelvis', 0.006 * b, 0.015 * s2, 0.008 * s2);
  set('Spine', 0.010 * b, -0.010 * s2, -0.006 * s2);
  set('Chest', 0.020 * b, 0.012 * s2, 0.004 * s2);
  set('Neck', -0.010 * b, -0.010 * s2, 0);
  set('Head', -0.012 * b + 0.02, 0.055 * Math.sin(w * t * 0.5 - 0.5), 0.012 * s2);
  // right arm (sword) breathing + micro swing
  set('R_Shoulder', 0, 0.015 * b, 0.010 * b);
  set('R_UpperArm', -0.020 - 0.022 * b, 0.015 * s2, -0.025 * b);
  set('R_Forearm', -0.030 * b - 0.02 * s2, 0.02 * s2, 0);
  set('R_Hand', 0.045 * Math.sin(w * t * 0.5 + 0.9), 0.03 * s2, 0.035 * Math.sin(w * t * 0.5 + 0.2));
  // left arm (shield) micro hold
  set('L_Shoulder', 0, -0.012 * b, -0.008 * b);
  set('L_UpperArm', -0.018 * b, -0.012 * s2, 0.022 * b);
  set('L_Forearm', -0.028 * b, -0.015 * s2, 0);
  set('L_Hand', 0.02 * Math.sin(w * t * 0.5 + 1.4), -0.02 * s2, 0);
  // legs: weight shift
  set('L_Thigh', 0.012 * s2, 0, 0.010 * s2);
  set('R_Thigh', -0.010 * s2, 0, -0.012 * s2);
  set('L_Shin', 0.016 * b, 0, 0);
  set('R_Shin', 0.010 * b, 0, 0);
  set('L_Foot', -0.010 * b, 0, 0);
  set('R_Foot', -0.006 * b, 0, 0);
  // cape gentle billow
  set('Cape_0', 0.030 * Math.sin(w * t) + 0.018 * Math.sin(w * 2.1 * t + 0.4), 0, 0.018 * Math.sin(w * 0.5 * t));
  set('Cape_1', 0.055 * Math.sin(w * t - 0.55) + 0.028 * Math.sin(w * 2.3 * t + 1.1), 0, 0.026 * Math.sin(w * 0.5 * t - 0.3));
  set('Cape_2', 0.085 * Math.sin(w * t - 1.15) + 0.048 * Math.sin(w * 2.6 * t + 1.7), 0, 0.04 * Math.sin(w * 0.5 * t - 0.7));
};

ANIM.poseRun = function (B, RE, t) {
  const p = TAU * t / 0.62;
  const sin = Math.sin, cos = Math.cos;
  function set(name, dx, dy, dz) {
    const e = RE[name];
    B[name].rotation.set(e[0] + (dx || 0), e[1] + (dy || 0), e[2] + (dz || 0));
  }
  // bob + forward lean
  B.Pelvis.position.set(0, 0.955 - 0.030 + 0.030 * Math.abs(Math.sin(p + 0.35)), 0);
  set('Pelvis', 0.16, 0.14 * sin(p), 0.030 * sin(p));
  set('Spine', 0.19, -0.10 * sin(p), -0.02 * sin(p));
  set('Chest', 0.09, -0.17 * sin(p), -0.03 * sin(p));
  set('Neck', -0.13, 0.02 * sin(p), 0);
  set('Head', -0.17, 0.09 * sin(p), 0);

  // legs (opposite phase)
  function leg(side, ph) {
    const th = -0.18 - 0.82 * sin(ph);
    const kn = 0.20 + 1.45 * Math.pow(Math.max(0, sin(ph - 4.712 + 0.55)), 1.15);
    const ft = -(th + kn) * 0.42 + 0.10;
    set(side + '_Thigh', th, 0, 0);
    set(side + '_Shin', kn, 0, 0);
    set(side + '_Foot', ft, 0, 0);
  }
  leg('L', p);
  leg('R', p + Math.PI);

  // arms: right arm (sword) swings with left leg; left arm (shield) in a modest guard
  set('R_Shoulder', 0.03 * sin(p), 0.05 * sin(p), 0);
  set('R_UpperArm', -0.18 - 0.48 * sin(p), 0.02, -0.10);
  set('R_Forearm', -0.38 - 0.20 * sin(p + 0.5), 0, 0);
  set('R_Hand', 0.08 + 0.08 * sin(p + 1.0), 0, 0.04 * sin(p));
  set('L_Shoulder', 0, -0.04 * sin(p), 0);
  set('L_UpperArm', -0.20 + 0.14 * sin(p), 0, 0.14);
  set('L_Forearm', -0.34 + 0.06 * sin(p + 0.4), 0, 0);
  set('L_Hand', 0.26 - 0.05 * sin(p + 0.4), 0.06, -0.03);
  // cape streaming back + flutter
  set('Cape_0', 0.46 + 0.08 * sin(2 * p + 0.3), 0, 0.04 * sin(p + 0.8));
  set('Cape_1', 0.20 + 0.14 * sin(2 * p - 0.5), 0, 0.05 * sin(p + 0.2));
  set('Cape_2', 0.16 + 0.18 * sin(2 * p - 1.3), 0, 0.06 * sin(p - 0.4));
};

ANIM.poseAttack = function (B, RE, t) {
  t = clamp(t, 0, 1);
  function set(name, dx, dy, dz) {
    const e = RE[name];
    B[name].rotation.set(e[0] + (dx || 0), e[1] + (dy || 0), e[2] + (dz || 0));
  }
  // keys: windup 0→0.26, hold 0.26→0.36, strike 0.36→0.50, follow 0.50→0.68, recover →1
  set('R_UpperArm',
    track(t, [[0, 0], [0.24, -2.32], [0.34, -2.55], [0.50, -0.95], [0.58, -0.72], [0.76, -0.62], [1, 0]]),
    0,
    track(t, [[0, 0], [0.24, -0.28], [0.34, -0.30], [0.50, -0.06], [0.60, -0.02], [1, 0]]));
  set('R_Forearm',
    track(t, [[0, 0], [0.24, -0.72], [0.34, -0.88], [0.50, -0.10], [0.58, 0.02], [0.76, -0.02], [1, 0]]),
    0, 0);
  set('R_Hand',
    track(t, [[0, 0], [0.24, -0.25], [0.34, -0.42], [0.46, 0.05], [0.52, 0.32], [0.64, 0.24], [1, 0]]),
    0,
    track(t, [[0, 0], [0.34, -0.12], [0.52, 0.18], [0.64, 0.12], [1, 0]]));
  set('R_Shoulder', 0, 0, track(t, [[0, 0], [0.24, -0.16], [0.34, -0.18], [0.50, 0.06], [1, 0]]));
  set('L_Shoulder', 0, 0, track(t, [[0, 0], [0.24, 0.07], [0.52, 0.05], [1, 0]]));
  set('L_UpperArm',
    track(t, [[0, 0], [0.24, -0.28], [0.34, -0.34], [0.52, -0.30], [0.64, -0.26], [1, -0.04]]),
    0,
    track(t, [[0, 0], [0.24, 0.22], [0.34, 0.27], [0.52, 0.24], [0.64, 0.20], [1, 0]]));
  set('L_Forearm',
    track(t, [[0, 0], [0.24, -0.45], [0.34, -0.56], [0.52, -0.58], [0.64, -0.52], [1, -0.04]]),
    0, 0);
  set('L_Hand',
    track(t, [[0, 0], [0.24, 0.58], [0.34, 0.72], [0.52, 0.74], [0.64, 0.66], [1, 0.02]]),
    track(t, [[0, 0], [0.34, 0.10], [0.52, 0.06], [1, 0]]),
    track(t, [[0, 0], [0.34, -0.06], [0.52, -0.04], [1, 0]]));
  set('Spine',
    track(t, [[0, 0], [0.24, -0.10], [0.34, -0.12], [0.50, 0.22], [0.58, 0.26], [0.76, 0.14], [1, 0]]),
    track(t, [[0, 0], [0.24, -0.16], [0.34, -0.18], [0.50, 0.10], [0.58, 0.12], [0.76, 0.06], [1, 0]]),
    0);
  set('Chest',
    track(t, [[0, 0], [0.24, -0.04], [0.50, 0.16], [0.58, 0.18], [0.76, 0.09], [1, 0]]),
    track(t, [[0, 0], [0.24, -0.22], [0.34, -0.24], [0.50, 0.12], [0.58, 0.14], [0.76, 0.07], [1, 0]]),
    track(t, [[0, 0], [0.34, -0.04], [0.52, 0.04], [1, 0]]));
  set('Pelvis',
    0,
    track(t, [[0, 0], [0.24, -0.10], [0.34, -0.11], [0.52, 0.08], [0.62, 0.09], [0.8, 0.03], [1, 0]]),
    track(t, [[0, 0], [0.34, 0.02], [0.52, -0.03], [1, 0]]));
  B.Pelvis.position.set(0,
    0.955 + track(t, [[0, 0], [0.24, 0.012], [0.38, 0.0], [0.52, -0.058], [0.64, -0.060], [0.82, -0.02], [1, 0]]),
    track(t, [[0, 0], [0.36, 0.01], [0.52, 0.07], [0.64, 0.075], [0.84, 0.02], [1, 0]]));
  set('Neck', track(t, [[0, 0], [0.50, 0.06], [1, 0]]), track(t, [[0, 0], [0.24, 0.08], [0.52, -0.04], [1, 0]]), 0);
  set('Head',
    track(t, [[0, 0], [0.24, -0.03], [0.52, 0.14], [0.64, 0.14], [1, 0]]),
    track(t, [[0, 0], [0.24, 0.16], [0.34, 0.18], [0.52, -0.06], [0.64, -0.06], [1, 0]]),
    0);

  // legs: forward left step, right leg braces back
  set('L_Thigh', track(t, [[0, 0], [0.34, -0.08], [0.52, -0.40], [0.64, -0.42], [0.84, -0.16], [1, 0]]), 0, track(t, [[0, 0], [0.52, 0.04], [1, 0]]));
  set('L_Shin', track(t, [[0, 0], [0.34, 0.10], [0.52, 0.40], [0.64, 0.42], [0.84, 0.18], [1, 0]]), 0, 0);
  set('L_Foot', track(t, [[0, 0], [0.34, -0.04], [0.52, -0.06], [0.84, -0.02], [1, 0]]), 0, 0);
  set('R_Thigh', track(t, [[0, 0], [0.34, 0.10], [0.52, 0.26], [0.64, 0.28], [0.84, 0.10], [1, 0]]), 0, track(t, [[0, 0], [0.52, -0.04], [1, 0]]));
  set('R_Shin', track(t, [[0, 0], [0.34, 0.10], [0.52, 0.42], [0.64, 0.44], [0.84, 0.18], [1, 0]]), 0, 0);
  set('R_Foot', track(t, [[0, 0], [0.52, 0.22], [0.64, 0.23], [0.84, 0.08], [1, 0]]), 0, 0);

  // cape whips with the strike
  set('Cape_0', track(t, [[0, 0.02], [0.24, 0.10], [0.42, -0.10], [0.52, 0.34], [0.70, 0.18], [1, 0.02]]), 0,
    track(t, [[0, 0], [0.52, -0.05], [0.7, 0.03], [1, 0]]));
  set('Cape_1', track(t, [[0, 0.02], [0.24, 0.12], [0.45, -0.14], [0.56, 0.40], [0.72, 0.16], [1, 0.02]]), 0,
    track(t, [[0, 0], [0.56, -0.06], [0.74, 0.04], [1, 0]]));
  set('Cape_2', track(t, [[0, 0.02], [0.24, 0.15], [0.48, -0.18], [0.60, 0.44], [0.78, 0.12], [1, 0.02]]), 0,
    track(t, [[0, 0], [0.60, -0.08], [0.78, 0.05], [1, 0]]));
};

/* attack VFX window (0..1 of the attack timeline) */
ANIM.slashWindow = [0.355, 0.745];
ANIM.slashFor = function (cls) {
  cls = ANIM.baseClass(cls);
  if (cls === 'assassin') return { win: [0.205, 0.545], pos: [0.02, 1.06, 0.40], scale: 0.78 };
  if (cls === 'mage') return null;
  if (cls === 'archer') return null;
  return { win: [0.355, 0.745], pos: [0.05, 1.14, 0.44], scale: 1.0 };
};

/* ── 3D slash ribbon (arc sweep, rebuilt per frame) ── */
ANIM.SLASH = { rIn: 0.62, rOut: 0.90, aStart: 2.28, aEnd: -0.66, arc: 0.84, segs: 48 };

ANIM.makeSlash = function () {
  const group = new THREE.Group();
  group.name = 'VFX_Slash';
  group.visible = false;
  const S = ANIM.SLASH;
  const pos = new Float32Array((S.segs + 1) * 2 * 3);
  const uv = new Float32Array((S.segs + 1) * 2 * 2);
  const idx = [];
  for (let i = 0; i <= S.segs; i++) {
    const f = i / S.segs;
    uv[i * 4] = f; uv[i * 4 + 1] = 0;
    uv[i * 4 + 2] = f; uv[i * 4 + 3] = 1;
    if (i < S.segs) {
      const A = i * 2, B = A + 1, C = A + 2, D = A + 3;
      idx.push(A, B, D, A, D, C);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  // comet texture: u 0 (tail) → 1 (bright head)
  const W = 512, H = 64;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1);
    const across = Math.pow(Math.max(0, Math.sin(v * Math.PI)), 0.72);
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1);
      const outer = 0.30 + 0.70 * smooth(0.30, 0.96, v);
      const a = Math.pow(u, 2.2) * across * outer * (1 - smooth(0.965, 1.0, u)) * 0.92;
      const core = Math.pow(u, 4.6) * Math.pow(Math.max(0, Math.sin(v * Math.PI)), 4.0) * smooth(0.55, 0.88, v) * (1 - smooth(0.93, 1.0, u));
      const i = (y * W + x) * 4;
      img.data[i] = 255;
      img.data[i + 1] = Math.min(255, 140 + 115 * core);
      img.data[i + 2] = Math.min(255, 56 + 170 * core);
      img.data[i + 3] = Math.min(255, 255 * a);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.encoding = THREE.sRGBEncoding;
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    side: THREE.DoubleSide, toneMapped: false, opacity: 1.0
  });
  const ribbon = new THREE.Mesh(geo, mat);
  ribbon.frustumCulled = false;
  group.add(ribbon);
  const ribbon2 = new THREE.Mesh(geo, mat.clone());
  ribbon2.position.z = 0.014;
  group.add(ribbon2);
  group.userData = { ribbon: ribbon, ribbon2: ribbon2, tex: tex };
  return group;
};

ANIM.setSlashSweep = function (slash, aTail, aHead) {
  const S = ANIM.SLASH;
  const rb = slash.userData.ribbon;
  const p = rb.geometry.attributes.position;
  for (let i = 0; i <= S.segs; i++) {
    const f = i / S.segs;
    const a = lerp(aTail, aHead, f);
    // widen towards the head
    const taper = 0.15 + 0.85 * Math.sin(Math.min(1, f * 1.02 + 0.04) * Math.PI * 0.5);
    const ro = lerp(S.rIn + 0.02, S.rOut, taper);
    p.setXYZ(i * 2, Math.cos(a) * S.rIn, Math.sin(a) * S.rIn, 0);
    p.setXYZ(i * 2 + 1, Math.cos(a) * ro, Math.sin(a) * ro, 0);
  }
  p.needsUpdate = true;
  rb.geometry.computeBoundingSphere();
};

ANIM.updateSlash = function (slash, attackT, playing, cls) {
  const cfg = ANIM.slashFor(cls || 'warrior');
  const t = clamp(attackT, 0, 1);
  if (!cfg || !playing || t < cfg.win[0] || t > cfg.win[1]) {
    slash.visible = false;
    return;
  }
  const win = cfg.win;
  slash.visible = true;
  const S = ANIM.SLASH;
  const s = (t - win[0]) / (win[1] - win[0]); // 0..1
  const head = lerp(S.aStart, S.aEnd, easeInOut(Math.min(1, s * 1.35)));
  const tail = Math.max(S.aEnd - 0.4, head - S.arc);
  ANIM.setSlashSweep(slash, tail, head);
  const fade = 1 - smooth(0.62, 1.0, s);
  slash.userData.ribbon.material.opacity = 0.9 * fade;
  slash.userData.ribbon2.material.opacity = 0.42 * fade * smooth(0.0, 0.25, s);
  if (cls === 'assassin') {
    slash.rotation.set(-0.18, 0.10, 0.10 - 0.32 * s);
    slash.position.set(cfg.pos[0], cfg.pos[1] - 0.04 * s, cfg.pos[2] + 0.03 * s);
  } else {
    slash.rotation.set(-0.16, 0.08, -0.06);
    slash.position.set(cfg.pos[0], cfg.pos[1] - 0.10 * s, cfg.pos[2] + 0.03 * s);
  }
  const sc = (cfg.scale || 1) * (0.96 + 0.12 * s);
  slash.scale.set(sc, sc, sc);
};

/* ─────────── class-specific idle / run tweaks (staff hold, orb hand, crouch) ─────────── */
ANIM.tweak = function (cls, B, RE, name, t) {
  cls = ANIM.baseClass(cls);
  function add(name, dx, dy, dz) {
    const e = RE[name];
    B[name].rotation.set(e[0] + (dx || 0), e[1] + (dy || 0), e[2] + (dz || 0));
  }
  function addCur(name, dx, dy, dz) {
    B[name].rotation.x += dx || 0; B[name].rotation.y += dy || 0; B[name].rotation.z += dz || 0;
  }
  if (cls === 'mage') {
    if (name === 'idle') {
      // staff hand steady at the side, orb palm raised in front-left
      addCur('R_UpperArm', -0.06, 0, 0.06);
      addCur('R_Forearm', -0.28, 0, 0.05);
      addCur('L_UpperArm', -0.34, 0.10, 0.14);
      addCur('L_Forearm', -1.02, 0.15, 0.0);
      addCur('L_Hand', 0.12, 0.0, 0.10);
    } else if (name === 'run') {
      addCur('R_UpperArm', -0.10, 0, 0.10);
      addCur('R_Forearm', -0.45, 0, 0.05);
      addCur('L_UpperArm', -0.42, 0.05, 0.10);
      addCur('L_Forearm', -0.95, 0.10, 0);
      addCur('L_Hand', 0.10, 0, 0.08);
      // long robe cape hangs closer to the back (no stiff board)
      addCur('Cape_0', -0.42, 0, 0);
      addCur('Cape_1', -0.15, 0, 0);
      addCur('Cape_2', -0.12, 0, 0);
    }
  } else if (cls === 'assassin') {
    if (name === 'idle') {
      B.Pelvis.position.y -= 0.030;
      addCur('Pelvis', 0.05, 0.05, 0);
      addCur('Spine', 0.10, -0.03, 0);
      addCur('Chest', 0.05, -0.04, 0);
      addCur('Head', -0.12, 0.02, 0);
      addCur('L_Thigh', -0.10, 0, 0.04);
      addCur('R_Thigh', -0.06, 0, -0.04);
      addCur('L_Shin', 0.18, 0, 0); addCur('R_Shin', 0.14, 0, 0);
      addCur('L_Foot', -0.08, 0, 0); addCur('R_Foot', -0.08, 0, 0);
      addCur('R_UpperArm', -0.18, 0, -0.10);
      addCur('R_Forearm', -0.42, 0, 0);
      addCur('L_UpperArm', -0.20, 0, 0.12);
      addCur('L_Forearm', -0.48, 0, 0);
      addCur('R_Hand', 0.10, 0, 0);
      addCur('L_Hand', 0.10, 0, 0);
    } else if (name === 'run') {
      B.Pelvis.position.y -= 0.045;
      addCur('Spine', 0.10, 0, 0);
      addCur('Chest', 0.06, 0, 0);
      addCur('R_Forearm', -0.30, 0, 0);
      addCur('L_Forearm', -0.30, 0, 0);
    }
  } else if (cls === 'archer') {
    if (name === 'idle') {
      addCur('L_UpperArm', -0.06, 0, 0.08);
      addCur('L_Forearm', -0.16, 0, 0);
      addCur('R_UpperArm', -0.05, 0, -0.05);
      addCur('R_Forearm', -0.22, 0, 0);
    } else if (name === 'run') {
      addCur('L_UpperArm', 0.06, 0, 0.06);
      addCur('L_Forearm', -0.20, 0, 0);
    }
  }
};

/* ─────────── ARCHER attack: draw & loose (1.36s) ─────────── */
ANIM.poseAttack_archer = function (B, RE, t) {
  t = clamp(t, 0, 1);
  function set(name, dx, dy, dz) {
    const e = RE[name];
    B[name].rotation.set(e[0] + (dx || 0), e[1] + (dy || 0), e[2] + (dz || 0));
  }
  // raise bow arm (L) 0→0.22, hold aiming through draw 0.22→0.46, recoil 0.52→0.64, relax →1
  const aim = track(t, [[0, 0], [0.20, 1], [0.56, 1], [0.72, 0.86], [1, 0]]);
  set('L_UpperArm', -1.42 * aim, 0.18 * aim, 0.16 * aim);
  set('L_Forearm', -0.10 * aim, 0.06 * aim, 0.04 * aim);
  set('L_Hand', 0.10 * aim + track(t, [[0.50, 0], [0.56, -0.22], [0.66, 0.12], [0.82, 0], [1, 0]]), 0, 0);
  set('L_Shoulder', 0, 0, 0.10 * aim);
  // right hand draws string to cheek 0.08→0.24, holds 0.24→0.46, release snap 0.46→0.56, relax 0.66→1
  const draw = track(t, [[0, 0], [0.10, 0.55], [0.26, 1], [0.455, 1], [0.56, 0.18], [0.74, 0.10], [1, 0]]);
  set('R_UpperArm', -1.02 * draw, 0.26 * draw, 0.34 * draw);
  set('R_Forearm', -2.10 * draw, 0.20 * draw, 0);
  set('R_Hand', -0.15 * draw + track(t, [[0.455, 0], [0.52, 0.55], [0.62, 0.10], [1, 0]]), 0, 0.10 * draw);
  set('R_Shoulder', 0, -0.10 * draw, 0.08 * draw);
  // torso twists right shoulder back (negative Y), slight lean; snap open on release
  set('Spine', -0.05 * aim + track(t, [[0, 0], [0.26, -0.07], [0.455, -0.08], [0.56, 0.05], [0.8, 0.01], [1, 0]]),
    -0.14 * draw + track(t, [[0.455, 0], [0.56, 0.10], [0.8, 0.02], [1, 0]]), 0);
  set('Chest', -0.04 * aim, -0.26 * draw + track(t, [[0.455, 0], [0.56, 0.14], [0.8, 0.03], [1, 0]]), 0);
  set('Head', -0.03 * aim, 0.26 * draw, 0);
  set('Neck', 0, 0.08 * draw, 0);
  B.Pelvis.position.set(0.006 * aim,
    0.955 + track(t, [[0, 0], [0.24, -0.022], [0.455, -0.026], [0.56, -0.014], [0.8, -0.006], [1, 0]]),
    track(t, [[0, 0], [0.22, -0.012], [0.455, -0.016], [0.56, 0.030], [0.72, 0.026], [1, 0]]));
  set('Pelvis', 0, -0.10 * draw + track(t, [[0.455, 0], [0.56, 0.07], [0.8, 0.01], [1, 0]]), 0);
  // stance: left foot forward, right braced
  set('L_Thigh', -0.16 * aim, 0, 0.06 * aim);
  set('L_Shin', 0.16 * aim, 0, 0);
  set('L_Foot', -0.02 * aim, 0, 0);
  set('R_Thigh', 0.10 * aim, 0, -0.06 * aim);
  set('R_Shin', 0.16 * aim, 0, 0);
  set('R_Foot', -0.06 * aim, 0, 0);
  // cape streams out with the draw, flares on release
  set('Cape_0', 0.05 * aim + track(t, [[0.46, 0], [0.60, 0.14], [0.8, 0.04], [1, 0]]), 0, 0.03 * Math.sin(t * 12) * aim);
  set('Cape_1', 0.08 * aim + track(t, [[0.46, 0], [0.64, 0.18], [0.84, 0.05], [1, 0]]), 0, 0);
  set('Cape_2', 0.10 * aim + track(t, [[0.46, 0], [0.68, 0.20], [0.88, 0.05], [1, 0]]), 0, 0);
};

/* ─────────── MAGE attack: charge · thrust cast · burst (1.28s) ─────────── */
ANIM.poseAttack_mage = function (B, RE, t) {
  t = clamp(t, 0, 1);
  function set(name, dx, dy, dz) {
    const e = RE[name];
    B[name].rotation.set(e[0] + (dx || 0), e[1] + (dy || 0), e[2] + (dz || 0));
  }
  const rise = track(t, [[0, 0], [0.26, 1], [0.44, 1], [0.52, 1.10], [0.72, 1.04], [1, 0]]);
  const tremble = Math.sin(t * 70) * 0.012 * pulse(t, 0.28, 0.34, 0.44, 0.50);
  // staff arm (R): lift → thrust forward at 0.46–0.56 → hold → lower
  set('R_UpperArm', -1.52 * rise + track(t, [[0.44, 0], [0.54, -0.34], [0.74, -0.26], [1, 0]]) + tremble, 0.10 * rise, 0.22 * rise);
  set('R_Forearm', -0.62 * rise + track(t, [[0.44, 0], [0.54, 0.46], [0.74, 0.34], [1, 0]]), 0.08 * rise, 0);
  set('R_Hand', 0.24 * rise, 0, 0.10 * rise);
  set('R_Shoulder', 0, 0.06 * rise, 0.16 * rise);
  // orb hand (L): palm forward, pushes at the cast
  set('L_UpperArm', -1.22 * rise + track(t, [[0.44, 0], [0.54, -0.26], [0.74, -0.18], [1, 0]]) - tremble, 0.14 * rise, 0.34 * rise);
  set('L_Forearm', -0.78 * rise + track(t, [[0.44, 0], [0.54, 0.52], [0.74, 0.38], [1, 0]]), 0.20 * rise, 0.10 * rise);
  set('L_Hand', 0.18 * rise - track(t, [[0.44, 0], [0.54, -0.45], [0.74, -0.30], [1, 0]]), 0, 0.14 * rise);
  set('L_Shoulder', 0, 0.08 * rise, 0.12 * rise);
  // torso: lean back gathering, then whip forward on the cast
  set('Spine', track(t, [[0, 0], [0.26, -0.10], [0.44, -0.12], [0.54, 0.17], [0.74, 0.13], [1, 0]]),
    track(t, [[0, 0], [0.26, 0.14], [0.44, 0.16], [0.54, -0.06], [0.74, -0.04], [1, 0]]), 0);
  set('Chest', track(t, [[0, 0], [0.26, -0.06], [0.44, -0.08], [0.54, 0.12], [0.74, 0.09], [1, 0]]),
    track(t, [[0, 0], [0.26, 0.18], [0.44, 0.20], [0.54, -0.08], [0.74, -0.05], [1, 0]]), 0);
  set('Head', track(t, [[0, 0], [0.26, 0.08], [0.44, 0.10], [0.54, -0.10], [0.74, -0.07], [1, 0]]),
    track(t, [[0, 0], [0.26, -0.16], [0.44, -0.18], [0.54, 0.05], [1, 0]]), 0);
  B.Pelvis.position.set(0,
    0.955 + track(t, [[0, 0], [0.26, 0.012], [0.44, 0.016], [0.54, -0.052], [0.74, -0.046], [1, 0]]),
    track(t, [[0, 0], [0.26, -0.020], [0.44, -0.026], [0.54, 0.060], [0.74, 0.052], [1, 0]]));
  set('Pelvis', 0, track(t, [[0, 0], [0.26, 0.06], [0.44, 0.07], [0.54, -0.04], [0.74, -0.03], [1, 0]]), 0);
  // stance
  set('L_Thigh', track(t, [[0, 0], [0.30, -0.10], [0.54, -0.30], [0.74, -0.26], [1, 0]]), 0, track(t, [[0, 0], [0.54, 0.06], [1, 0]]));
  set('L_Shin', track(t, [[0, 0], [0.30, 0.10], [0.54, 0.30], [0.74, 0.26], [1, 0]]), 0, 0);
  set('L_Foot', track(t, [[0, 0], [0.54, -0.06], [1, 0]]), 0, 0);
  set('R_Thigh', track(t, [[0, 0], [0.30, 0.06], [0.54, 0.20], [0.74, 0.18], [1, 0]]), 0, track(t, [[0, 0], [0.54, -0.05], [1, 0]]));
  set('R_Shin', track(t, [[0, 0], [0.30, 0.12], [0.54, 0.30], [0.74, 0.26], [1, 0]]), 0, 0);
  set('R_Foot', track(t, [[0, 0], [0.54, 0.14], [0.74, 0.12], [1, 0]]), 0, 0);
  // cape billows with the surge
  set('Cape_0', track(t, [[0, 0.01], [0.26, -0.07], [0.44, -0.10], [0.56, 0.30], [0.76, 0.14], [1, 0.01]]), 0, track(t, [[0, 0], [0.56, -0.05], [0.76, 0.03], [1, 0]]));
  set('Cape_1', track(t, [[0, 0.01], [0.26, -0.08], [0.46, -0.12], [0.60, 0.36], [0.78, 0.14], [1, 0.01]]), 0, track(t, [[0, 0], [0.60, -0.06], [0.78, 0.04], [1, 0]]));
  set('Cape_2', track(t, [[0, 0.01], [0.26, -0.10], [0.48, -0.15], [0.64, 0.40], [0.82, 0.12], [1, 0.01]]), 0, track(t, [[0, 0], [0.64, -0.08], [0.82, 0.05], [1, 0]]));
};

/* ─────────── ASSASSIN attack: cross slash → backhand stab (0.82s) ─────────── */
ANIM.poseAttack_assassin = function (B, RE, t) {
  t = clamp(t, 0, 1);
  function set(name, dx, dy, dz) {
    const e = RE[name];
    B[name].rotation.set(e[0] + (dx || 0), e[1] + (dy || 0), e[2] + (dz || 0));
  }
  // R arm: windup (0→0.20), slash across (0.20→0.36), hold low (0.36→0.55), recover →1
  set('R_UpperArm',
    track(t, [[0, 0], [0.18, -1.28], [0.24, -1.42], [0.36, -0.42], [0.52, -0.25], [0.75, -0.18], [1, 0]]),
    track(t, [[0, 0], [0.18, 0.42], [0.36, -0.30], [0.52, -0.22], [1, 0]]),
    track(t, [[0, 0], [0.18, -0.62], [0.24, -0.66], [0.36, 0.34], [0.52, 0.22], [0.75, 0.16], [1, 0]]));
  set('R_Forearm',
    track(t, [[0, 0], [0.18, -1.05], [0.24, -1.15], [0.36, -0.22], [0.52, -0.30], [0.75, -0.42], [1, 0]]),
    0, 0);
  set('R_Hand', track(t, [[0, 0], [0.18, -0.30], [0.24, -0.40], [0.36, 0.22], [0.52, 0.10], [1, 0]]),
    0, track(t, [[0, 0], [0.18, -0.25], [0.36, 0.30], [0.52, 0.16], [1, 0]]));
  set('R_Shoulder', 0, track(t, [[0, 0], [0.18, -0.16], [0.36, 0.12], [1, 0]]), track(t, [[0, 0], [0.18, 0.10], [0.36, -0.08], [1, 0]]));
  // L arm: coiled (0→0.30), backhand stab forward (0.34→0.48), hold, recover →1
  set('L_UpperArm',
    track(t, [[0, 0], [0.20, -0.72], [0.34, -1.25], [0.48, -1.58], [0.62, -1.48], [0.82, -0.80], [1, 0]]),
    track(t, [[0, 0], [0.20, 0.20], [0.48, -0.16], [1, 0]]),
    track(t, [[0, 0], [0.20, 0.56], [0.34, 0.42], [0.48, 0.04], [0.62, 0.08], [1, 0]]));
  set('L_Forearm',
    track(t, [[0, 0], [0.20, -1.22], [0.34, -1.05], [0.48, -0.14], [0.62, -0.20], [0.82, -0.62], [1, 0]]),
    0, 0);
  set('L_Hand', track(t, [[0, 0], [0.20, -0.26], [0.48, 0.16], [0.62, 0.08], [1, 0]]),
    0, track(t, [[0, 0], [0.20, 0.22], [0.48, -0.12], [1, 0]]));
  set('L_Shoulder', 0, 0, track(t, [[0, 0], [0.20, -0.10], [0.48, 0.08], [1, 0]]));
  // torso twist: right → left on slash, snap back, lunge forward on stab
  set('Spine',
    track(t, [[0, 0], [0.18, -0.10], [0.34, 0.14], [0.48, 0.22], [0.66, 0.12], [1, 0]]),
    track(t, [[0, 0], [0.18, -0.26], [0.36, 0.20], [0.48, 0.16], [0.66, 0.06], [1, 0]]), 0);
  set('Chest',
    track(t, [[0, 0], [0.18, -0.06], [0.36, 0.12], [0.48, 0.16], [0.66, 0.08], [1, 0]]),
    track(t, [[0, 0], [0.18, -0.34], [0.36, 0.30], [0.48, 0.22], [0.66, 0.08], [1, 0]]),
    track(t, [[0, 0], [0.18, -0.08], [0.40, 0.10], [0.52, 0.12], [1, 0]]));
  set('Head', track(t, [[0, 0], [0.18, 0.06], [0.40, -0.06], [0.52, -0.10], [0.7, -0.06], [1, 0]]),
    track(t, [[0, 0], [0.18, 0.32], [0.36, -0.14], [0.48, -0.10], [0.66, -0.04], [1, 0]]), 0);
  B.Pelvis.position.set(0,
    0.955 + track(t, [[0, 0], [0.18, -0.020], [0.36, -0.058], [0.50, -0.070], [0.68, -0.052], [0.86, -0.020], [1, 0]]),
    track(t, [[0, 0], [0.18, -0.01], [0.36, 0.07], [0.50, 0.10], [0.68, 0.07], [0.86, 0.02], [1, 0]]));
  set('Pelvis', 0,
    track(t, [[0, 0], [0.18, -0.18], [0.36, 0.12], [0.48, 0.10], [0.66, 0.03], [1, 0]]),
    track(t, [[0, 0], [0.18, -0.04], [0.40, 0.04], [1, 0]]));
  // lunge step & braced back leg
  set('L_Thigh', track(t, [[0, 0], [0.18, -0.14], [0.36, -0.44], [0.50, -0.50], [0.68, -0.36], [0.86, -0.14], [1, 0]]), 0, track(t, [[0, 0], [0.36, 0.06], [1, 0]]));
  set('L_Shin', track(t, [[0, 0], [0.18, 0.14], [0.36, 0.44], [0.50, 0.50], [0.68, 0.34], [0.86, 0.12], [1, 0]]), 0, 0);
  set('L_Foot', track(t, [[0, 0], [0.36, -0.08], [0.68, -0.04], [1, 0]]), 0, 0);
  set('R_Thigh', track(t, [[0, 0], [0.18, 0.10], [0.36, 0.24], [0.50, 0.30], [0.68, 0.22], [0.86, 0.08], [1, 0]]), 0, track(t, [[0, 0], [0.36, -0.06], [1, 0]]));
  set('R_Shin', track(t, [[0, 0], [0.18, 0.14], [0.36, 0.40], [0.50, 0.46], [0.68, 0.32], [0.86, 0.12], [1, 0]]), 0, 0);
  set('R_Foot', track(t, [[0, 0], [0.36, 0.22], [0.50, 0.26], [0.68, 0.16], [1, 0]]), 0, 0);
  // cloak whips through both cuts
  set('Cape_0', track(t, [[0, 0], [0.18, 0.10], [0.34, -0.08], [0.44, 0.30], [0.56, 0.34], [0.74, 0.14], [1, 0]]), 0, track(t, [[0, 0], [0.36, -0.06], [0.6, 0.04], [1, 0]]));
  set('Cape_1', track(t, [[0, 0], [0.18, 0.12], [0.38, -0.10], [0.48, 0.34], [0.60, 0.36], [0.78, 0.12], [1, 0]]), 0, track(t, [[0, 0], [0.40, -0.07], [0.64, 0.05], [1, 0]]));
  set('Cape_2', track(t, [[0, 0], [0.18, 0.15], [0.42, -0.12], [0.52, 0.38], [0.64, 0.36], [0.82, 0.10], [1, 0]]), 0, track(t, [[0, 0], [0.44, -0.08], [0.68, 0.05], [1, 0]]));
};

/* ─────────── MAGE cast burst VFX (additive ring + flash, positioned at the orb sockets) ─────────── */
ANIM.makeBurst = function () {
  const group = new THREE.Group();
  group.name = 'VFX_ArcaneBurst';
  group.visible = false;
  // radial glow sprite-like disc texture
  const S = 128, c = document.createElement('canvas'); c.width = S; c.height = S;
  const ctx = c.getContext('2d');
  const grd = ctx.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(230,248,255,0.95)');
  grd.addColorStop(0.22, 'rgba(120,205,255,0.78)');
  grd.addColorStop(0.55, 'rgba(70,140,255,0.30)');
  grd.addColorStop(1, 'rgba(40,80,255,0)');
  ctx.fillStyle = grd; ctx.fillRect(0, 0, S, S);
  // ring texture
  const c2 = document.createElement('canvas'); c2.width = S; c2.height = S;
  const x2 = c2.getContext('2d');
  const rg = x2.createRadialGradient(S / 2, S / 2, S * 0.20, S / 2, S / 2, S * 0.5);
  rg.addColorStop(0, 'rgba(120,200,255,0)');
  rg.addColorStop(0.62, 'rgba(150,220,255,0.85)');
  rg.addColorStop(0.80, 'rgba(210,240,255,0.95)');
  rg.addColorStop(1, 'rgba(90,150,255,0)');
  x2.fillStyle = rg; x2.fillRect(0, 0, S, S);
  const mkMat = function (cv) {
    const tx = new THREE.CanvasTexture(cv);
    tx.encoding = THREE.sRGBEncoding;
    return new THREE.MeshBasicMaterial({ map: tx, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, opacity: 1 });
  };
  const rings = [], glows = [];
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mkMat(c2));
    g.renderOrder = 997; g.frustumCulled = false;
    group.add(g); rings.push(g);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mkMat(c));
    fl.renderOrder = 996; fl.frustumCulled = false;
    group.add(fl); glows.push(fl);
  }
  group.userData = { rings: rings, glows: glows };
  return group;
};

ANIM.updateBurst = function (burst, rig, attackT, playing) {
  if (!burst) return;
  const t = clamp(attackT, 0, 1);
  const win = [0.44, 0.98];
  if (!playing || t < win[0] || t > win[1]) { burst.visible = false; return; }
  burst.visible = true;
  const s = (t - win[0]) / (win[1] - win[0]);
  const cam = burst.userData.cam; // camera ref (set by app each frame)
  rig.root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  // anchors: left-hand orb (main burst) + staff orb (secondary)
  const anchors = [['L_ShieldSocket', 1.0, 0.0], ['R_SwordSocket', 0.62, 0.12]];
  for (let a = 0; a < anchors.length; a++) {
    const node = rig.nodes[anchors[a][0]];
    node.getWorldPosition(v);
    if (a === 1) v.y += 0.30; // staff orb sits above the hand
    const k = anchors[a][1], delay = anchors[a][2];
    const ss = clamp((s - delay) / (1 - delay), 0, 1);
    for (let i = 0; i < 3; i++) {
      const ring = burst.userData.rings[a * 3 + i], glow = burst.userData.glows[a * 3 + i];
      const f = clamp((ss - i * 0.16) / 0.52, 0, 1);
      const vis = ss > i * 0.16;
      ring.visible = vis; glow.visible = vis;
      if (!vis) continue;
      ring.position.set(v.x, v.y + (i - 1) * 0.04, v.z + 0.02);
      const sc = (0.10 + 0.86 * easeOutCubic(f)) * (0.95 + 0.22 * i) * (a === 1 ? 0.85 : 1.0);
      ring.scale.set(sc, sc, sc);
      ring.material.opacity = (1 - smooth(0.55, 1.0, f)) * (0.85 - i * 0.18);
      if (cam) ring.quaternion.copy(cam.quaternion);
      ring.rotateZ(0.3 * i + ss * 1.4);
      glow.position.set(v.x, v.y, v.z + 0.03);
      const gs = (0.20 + 0.72 * easeOutCubic(f)) * k;
      glow.scale.set(gs, gs, gs);
      glow.material.opacity = (1 - smooth(0.35, 0.95, f)) * 0.95;
      if (cam) glow.quaternion.copy(cam.quaternion);
    }
  }
};
