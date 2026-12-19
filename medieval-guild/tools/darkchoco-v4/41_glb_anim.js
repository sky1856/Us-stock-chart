/* 다크초코 3D 엔진 v4.2 — GLB animation clip baking:
   the procedural Idle / Run / Attack motions are sampled into standard THREE.AnimationClip
   keyframe tracks (QuaternionKeyframeTrack per joint + Pelvis position track) so GLTFExporter
   embeds them in the .glb and GLTFLoader + AnimationMixer can play them back. */
'use strict';

ANIM.GLB_CLIPS = [
  { key: 'idle', name: 'Idle' },
  { key: 'run', name: 'Run' },
  { key: 'attack', name: 'Attack' }
];
ANIM.BAKE_FPS = 30;

/* bake one clip from the procedural motion (rig must be the active rig for cls) */
ANIM.bakeClip = function (rig, cls, animKey, fps) {
  fps = fps || ANIM.BAKE_FPS;
  const dur = ANIM.durFor(cls)[animKey];
  const seg = Math.max(8, Math.round(dur * fps));
  const n = seg + 1;
  const times = new Float32Array(n);
  for (let i = 0; i < n; i++) times[i] = dur * i / seg;
  const names = CHAR.JOINTS.map(function (d) { return d[0]; });
  const rot = {}, pos = {};
  for (let k = 0; k < names.length; k++) {
    rot[names[k]] = new Float32Array(n * 4);
    pos[names[k]] = new Float32Array(n * 3);
  }
  for (let i = 0; i < n; i++) {
    ANIM.apply(rig, animKey, times[i], cls);
    for (let k = 0; k < names.length; k++) {
      const b = rig.nodes[names[k]];
      const q = b.quaternion;
      rot[names[k]][i * 4] = q.x; rot[names[k]][i * 4 + 1] = q.y;
      rot[names[k]][i * 4 + 2] = q.z; rot[names[k]][i * 4 + 3] = q.w;
      b.position.toArray(pos[names[k]], i * 3);
    }
  }
  /* restore the rig to its rest (bind) pose */
  ANIM.apply(rig, 'rest', 0, cls);
  const tracks = [];
  let dropped = 0;
  for (let k = 0; k < names.length; k++) {
    const arr = rot[names[k]];
    let flat = true;
    for (let i = 4; i < arr.length && flat; i++) if (Math.abs(arr[i] - arr[i % 4]) > 1e-5) flat = false;
    if (flat && names[k] !== 'Pelvis') { dropped++; continue; }     /* v5.0 — drop constant joint keyframes (smaller GLB) */
    tracks.push(new THREE.QuaternionKeyframeTrack(names[k] + '.quaternion', times, arr));
  }
  tracks.push(new THREE.VectorKeyframeTrack('Pelvis.position', times, pos.Pelvis));
  const meta = ANIM.GLB_CLIPS.filter(function (c) { return c.key === animKey; })[0];
  const clip = new THREE.AnimationClip(meta ? meta.name : animKey, dur, tracks);
  clip.userData = { animKey: animKey, cls: cls, samples: n, fps: seg / dur, dropped: dropped };
  return clip;
};

ANIM.bakeClips = function (rig, cls, fps) {
  const clips = [];
  for (let i = 0; i < ANIM.GLB_CLIPS.length; i++) clips.push(ANIM.bakeClip(rig, cls, ANIM.GLB_CLIPS[i].key, fps));
  return clips;
};

/* clip manifest for UI / verification */
ANIM.clipManifest = function (cls) {
  const D = ANIM.durFor(cls);
  return ANIM.GLB_CLIPS.map(function (c) {
    return { name: c.name, key: c.key, duration: D[c.key], samples: Math.max(8, Math.round(D[c.key] * ANIM.BAKE_FPS)) + 1, tracks: CHAR.JOINTS.length + 1 };
  });
};
