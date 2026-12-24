// ual_rig_probe_v91.mjs — Node 전용 UAL GLB 리그·스킨·애니메이션 프로브 (?v=91 방패/투구/망토 물리 정합 QA)
//
//  · 브라우저·GLTFLoader 없이 ual_standard.glb(JSON+BIN 청크)를 직접 읽어 스켈레톤·바인드 행렬·
//    스킨드 메시·46개 애니메이션 클립을 THREE r147 수학만으로 평가한다.
//  · 실제 게임(ual_hero_v49.js)과 같은 변환: 블록 기하는 바인드(모델) 좌표로 만들고,
//    포즈 월드 = bone.matrixWorld(pose) * inverseBindMatrix * v (rigid 부착) /
//    스킨드 메시 = Σ w_i * (bone.matrixWorld_i(pose) * IBM_i) * v.
//  · 'three' 를 인자로 주입받는다(테스트에서 vendor three.min.js 전달).
import fs from 'node:fs';

const CT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function parseGLB(path) {
  const b = fs.readFileSync(path);
  const len = b.readUInt32LE(8);
  let o = 12, json = null, bin = null;
  while (o < len) {
    const cl = b.readUInt32LE(o), ct = b.readUInt32LE(o + 4);
    const data = b.subarray(o + 8, o + 8 + cl);
    if (ct === 0x4E4F534A) json = JSON.parse(data.toString('utf8'));
    else if (ct === 0x004E4942) bin = data;
    o += 8 + cl;
  }
  return { json, bin };
}

function accessor(json, bin, idx) {
  const a = json.accessors[idx];
  const bv = json.bufferViews[a.bufferView];
  const off = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const Arr = CT[a.componentType];
  const comps = NC[a.type];
  const n = a.count * comps;
  const out = new Arr(n);
  const bpe = Arr.BYTES_PER_ELEMENT;
  const stride = bv.byteStride || 0;
  if (!stride || stride === bpe * comps) {
    out.set(new Arr(bin.buffer, bin.byteOffset + off, n));
  } else {
    const view = new DataView(bin.buffer, bin.byteOffset + off, a.count * stride);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < comps; k++) {
      const p = i * stride + k * bpe;
      if (Arr === Float32Array) out[i * comps + k] = view.getFloat32(p, true);
      else if (Arr === Uint16Array) out[i * comps + k] = view.getUint16(p, true);
      else if (Arr === Uint32Array) out[i * comps + k] = view.getUint32(p, true);
      else if (Arr === Uint8Array) out[i * comps + k] = view.getUint8(p);
      else throw new Error('componentType ' + a.componentType);
    }
  }
  return out;
}

// three PropertyBinding.sanitizeNodeName: 공백 → '_', [ ] . : / 제거  ('DEF-hand.L' → 'DEF-handL')
export function sanitizeNodeName(name) {
  return String(name).replace(/\s/g, '_').replace(/[\[\]\.:\/]/g, '');
}

export function loadUALRig(THREE, glbPath) {
  const { json: j, bin } = parseGLB(glbPath);
  const nodes = j.nodes.map((n, i) => ({
    index: i, name: sanitizeNodeName(n.name || ('node' + i)),
    children: n.children || [], parent: -1,
    t: n.translation ? n.translation.slice() : [0, 0, 0],
    r: n.rotation ? n.rotation.slice() : [0, 0, 0, 1],
    s: n.scale ? n.scale.slice() : [1, 1, 1],
  }));
  nodes.forEach((n) => n.children.forEach((c) => { nodes[c].parent = n.index; }));
  const rootIdx = (j.scenes && j.scenes[0] && j.scenes[0].nodes) || [nodes.findIndex((n) => n.parent < 0)];

  const skin = j.skins[0];
  const jointIdx = skin.joints.slice();
  const ibm = accessor(j, bin, skin.inverseBindMatrices);

  const meshNodeIdx = j.nodes.findIndex((n) => n.mesh !== undefined);
  // 멀티-primitive GLB(ual_standard = Mannequin: M_Main + M_Joints) — 모든 primitive 를 읽는다.
  // 같은 skin 을 공유하며 실제 게임(GLTFLoader)도 primitive 마다 SkinnedMesh 를 만들어 전부 렌더한다.
  const primDefs = j.meshes[j.nodes[meshNodeIdx].mesh].primitives || [];
  const primitives = primDefs.map((prim, pi) => {
    const pPos = accessor(j, bin, prim.attributes.POSITION);
    const pJnt = accessor(j, bin, prim.attributes.JOINTS_0);
    const pWgt = accessor(j, bin, prim.attributes.WEIGHTS_0);
    const pIdx = accessor(j, bin, prim.indices);
    const pCount = j.accessors[prim.attributes.POSITION].count;
    const matName = (prim.material !== undefined && j.materials && j.materials[prim.material]) ? (j.materials[prim.material].name || ('material' + prim.material)) : ('primitive' + pi);
    return { index: pi, material: matName, pos: pPos, jnt: pJnt, wgt: pWgt, idx: pIdx, vCount: pCount, tris: pIdx.length / 3 };
  });
  if (!primitives.length) throw new Error('ual glb: no primitives');
  const P0 = primitives[0];
  // 하위 호환: pos/jnt/wgt/idx/vCount/tris 는 첫 primitive(M_Main = 게임 measureSkinned 기준 anchor).
  const pos = P0.pos;
  const jnt = P0.jnt;
  const wgt = P0.wgt;
  const idx = P0.idx;
  const vCount = P0.vCount;
  const tris = P0.tris;

  function computeWorld(localT, localR, localS) {
    const world = new Array(nodes.length);
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const build = (i) => {
      q.set(localR[i][0], localR[i][1], localR[i][2], localR[i][3]);
      v.set(localT[i][0], localT[i][1], localT[i][2]);
      sc.set(localS[i][0], localS[i][1], localS[i][2]);
      const p = new THREE.Matrix4().compose(v, q, sc);
      world[i] = nodes[i].parent >= 0 ? new THREE.Matrix4().multiplyMatrices(world[nodes[i].parent], p) : p;
      return world[i];
    };
    const visit = (i) => { build(i); for (const c of nodes[i].children) visit(c); };
    for (const r of rootIdx) visit(r);
    return world;
  }
  const restT = nodes.map((n) => n.t.slice());
  const restR = nodes.map((n) => n.r.slice());
  const restS = nodes.map((n) => n.s.slice());
  const worldRest = computeWorld(restT, restR, restS);
  const meshBindInv = worldRest[meshNodeIdx].clone().invert();

  function skinMatrices(world) {
    const out = [];
    for (let k = 0; k < jointIdx.length; k++) {
      const ib = new THREE.Matrix4().fromArray(ibm, k * 16);
      out.push(new THREE.Matrix4().multiplyMatrices(world[jointIdx[k]], ib).multiply(meshBindInv));
    }
    return out;
  }
  function skinnedPositions(skinMats, primIndex) {
    const pr = primIndex === undefined ? P0 : primitives[primIndex];
    const n = pr.vCount, p = pr.pos, jt = pr.jnt, wg = pr.wgt;
    const out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      let sx = 0, sy = 0, sz = 0;
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
      for (let k = 0; k < 4; k++) {
        const w = wg[i * 4 + k];
        if (w <= 0) continue;
        const m = skinMats[jt[i * 4 + k]].elements;
        sx += (m[0] * x + m[4] * y + m[8] * z + m[12]) * w;
        sy += (m[1] * x + m[5] * y + m[9] * z + m[13]) * w;
        sz += (m[2] * x + m[6] * y + m[10] * z + m[14]) * w;
      }
      out[i * 3] = sx; out[i * 3 + 1] = sy; out[i * 3 + 2] = sz;
    }
    return out;
  }
  /** 전 primitive(M_Main + M_Joints) 스킨드 정점 — 장애물 grid 용. */
  function skinnedPositionsAll(skinMats) {
    return primitives.map((_, pi) => skinnedPositions(skinMats, pi));
  }

  const clips = new Map();
  for (const a of j.animations || []) {
    const tracks = [];
    for (const ch of a.channels) {
      const s = a.samplers[ch.sampler];
      tracks.push({
        node: ch.target.node, path: ch.target.path, interp: s.interpolation || 'LINEAR',
        times: accessor(j, bin, s.input), vals: accessor(j, bin, s.output), comps: ch.target.path === 'rotation' ? 4 : 3,
      });
    }
    let dur = 0;
    for (const t of tracks) dur = Math.max(dur, t.times[t.times.length - 1]);
    clips.set(a.name, { name: a.name, tracks, duration: dur });
  }

  function poseAt(clipName, t, overrideTracks) {
    const clip = typeof clipName === 'string' ? clips.get(clipName) : clipName;
    const lt = restT.map((x) => x.slice()), lr = restR.map((x) => x.slice()), ls = restS.map((x) => x.slice());
    const applyTracks = (tracks) => {
      for (const tr of tracks) {
        const times = tr.times;
        let i0 = 0, i1 = 0;
        if (t <= times[0]) { i0 = i1 = 0; }
        else if (t >= times[times.length - 1]) { i0 = i1 = times.length - 1; }
        else {
          let lo = 0, hi = times.length - 1;
          while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (times[mid] <= t) lo = mid; else hi = mid; }
          i0 = lo; i1 = hi;
        }
        const c = tr.comps;
        let vals;
        if (i0 === i1 || tr.interp === 'STEP') vals = Array.from(tr.vals.subarray(i0 * c, i0 * c + c));
        else {
          const t0 = times[i0], t1 = times[i1];
          const f = (t1 - t0) > 1e-9 ? (t - t0) / (t1 - t0) : 0;
          if (c === 4) { const tmp = new Float32Array(4); THREE.Quaternion.slerpFlat(tmp, 0, tr.vals, i0 * 4, tr.vals, i1 * 4, f); vals = Array.from(tmp); }
          else { vals = [0, 0, 0]; for (let k = 0; k < 3; k++) vals[k] = tr.vals[i0 * 3 + k] + (tr.vals[i1 * 3 + k] - tr.vals[i0 * 3 + k]) * f; }
        }
        if (tr.path === 'rotation') lr[tr.node] = vals;
        else if (tr.path === 'translation') lt[tr.node] = vals;
        else if (tr.path === 'scale') ls[tr.node] = vals;
      }
    };
    if (clip) applyTracks(clip.tracks);
    if (overrideTracks) applyTracks(overrideTracks);
    return { clip: clip ? clip.name : 'REST', time: t, world: computeWorld(lt, lr, ls) };
  }

  const idxByName = {};
  nodes.forEach((n, i) => { idxByName[n.name] = i; });
  function boneSkinMatrix(pose, boneName) {
    const k = jointIdx.findIndex((ni) => nodes[ni].name === boneName);
    if (k < 0) throw new Error('not a skin joint: ' + boneName);
    const ib = new THREE.Matrix4().fromArray(ibm, k * 16);
    return new THREE.Matrix4().multiplyMatrices(pose.world[jointIdx[k]], ib).multiply(meshBindInv);
  }

  /* 합성 가드(block) 포즈 — 클립이 없는 방패 막기 자세를 결정론적으로 만든다.
   *  왼팔 upper_arm 을 앞으로 들고(어깨 굽힘), 팔꿈치를 굽혀 전완을 몸 앞 가슴 높이로 모은다. */
  function blockPose() {
    const pose = poseAt('Idle_Loop', 0.3);
    const boneIdx = (nm) => idxByName[nm];
    const D = Math.PI / 180;
    // 방패 막기 = 팔꿈치만 더 굽혀 방패를 몸 앞으로 세운다(상완은 그대로 → 견갑이 방패 쪽으로 넘어오지 않는다)
    const qa = new THREE.Quaternion();                                                                   // DEF-upper_armL (변화 없음)
    const qf = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.78, 0, 0, 'XYZ'));                // DEF-forearmL (팔꿈치 −45°)
    // 현재 포즈의 로컬 회전 위에 합성
    const mix = (nodeName, q) => {
      const idx = nodes.findIndex((n) => n.name === nodeName);
      // 현재 로컬 회전을 pose.world 에서 복원하지 않고 클립 리스트에서 가져오기 위해 clip tracks 를 override 로 넘긴다
      return idx;
    };
    const idl = clips.get('Idle_Loop');
    const getLocalR = (trgIdx) => {
      const arr = restR[trgIdx].slice();
      for (const tr of idl.tracks) {
        if (tr.node !== trgIdx || tr.path !== 'rotation') continue;
        const tt = 0.3, times = tr.times;
        let i0 = 0, i1 = 0;
        if (tt >= times[times.length - 1]) i0 = i1 = times.length - 1;
        else { let lo = 0, hi = times.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (times[mid] <= tt) lo = mid; else hi = mid; } i0 = lo; i1 = hi; }
        const f = (times[i1] - times[i0]) > 1e-9 ? (tt - times[i0]) / (times[i1] - times[i0]) : 0;
        const tmp = new Float32Array(4); THREE.Quaternion.slerpFlat(tmp, 0, tr.vals, i0 * 4, tr.vals, i1 * 4, f);
        for (let k = 0; k < 4; k++) arr[k] = tmp[k];
      }
      return arr;
    };
    const overrides = [];
    const a = boneIdx('DEF-upper_armL'), f = boneIdx('DEF-forearmL');
    const qa0 = new THREE.Quaternion().fromArray(getLocalR(a));
    const qf0 = new THREE.Quaternion().fromArray(getLocalR(f));
    const qa1 = qa0.clone().multiply(qa), qf1 = qf0.clone().multiply(qf);
    overrides.push({ node: a, path: 'rotation', comps: 4, interp: 'STEP', times: new Float32Array([0, 1]), vals: new Float32Array([...qa1.toArray(), ...qa1.toArray()]) });
    overrides.push({ node: f, path: 'rotation', comps: 4, interp: 'STEP', times: new Float32Array([0, 1]), vals: new Float32Array([...qf1.toArray(), ...qf1.toArray()]) });
    return poseAt('Idle_Loop', 0.3, overrides);
  }

  return {
    nodes, rootIdx, jointIdx, ibm, vCount, tris, pos, jnt, wgt, idx,
    primitives, skinnedPositionsAll,
    worldRest, skinMatrices, skinnedPositions, clips, poseAt, blockPose, boneSkinMatrix, boneNode: (nm) => idxByName[nm],
    jointNames: jointIdx.map((ni) => nodes[ni].name),
  };
}
