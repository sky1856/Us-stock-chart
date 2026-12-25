#!/usr/bin/env python3
"""Mixamo (mixamorig:*, 65 bones, FBX 7.7) -> warrior-apose-rigged.glb (DEF-*, 53 joints) real mocap retarget.

Method (world-delta + rest-direction alignment):
  For every mapped bone b:
    S0_b = Mixamo rest world rotation (T-pose), S_b(t) = animated world rotation
    T0_b = DEF rest world rotation (A-pose)
    C_b  = shortest-arc rotation aligning target rest bone dir (T0_b * +Y) to source rest bone dir (S0_b * +Y)
           (removes the A-pose vs T-pose rest difference; Mixamo animation deltas are then applied in WORLD space)
    T_b(t) = (S_b(t) * S0_b^T) * C_b * T0_b
    q_local_b(t) = T_parent_b(t)^T * T_b(t)
  Hips translation: target hips world pos = T0_hips + s*(p_src(t) - p_src_rest), s = legT/legS (keeps feet on floor)
  Attacks: forward Z travel stripped (in-place) — z(t) := z(src frame0).
"""
import sys, json, math, numpy as np
import os as _os
sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from fbx_anim import FbxClip
from glb_rig import GlbRig, mat_to_quat, quat_to_mat

HERE = _os.path.dirname(_os.path.abspath(__file__))
MIX = _os.environ.get('MIXAMO_FBX_DIR', '/workspace/work/mixamo-sword-shield/')   # Mixamo 'Sword And Shield' FBX 17종(다운로드 원본)
GLB = _os.path.normpath(_os.path.join(HERE, '../../models/test/warrior-apose-rigged.glb'))

MAP = {
    'mixamorig:Hips': 'DEF-hips',
    'mixamorig:Spine': 'DEF-spine.001',
    'mixamorig:Spine1': 'DEF-spine.002',
    'mixamorig:Spine2': 'DEF-spine.003',
    'mixamorig:Neck': 'DEF-neck',
    'mixamorig:Head': 'DEF-head',
    'mixamorig:LeftShoulder': 'DEF-shoulder.L',
    'mixamorig:LeftArm': 'DEF-upper_arm.L',
    'mixamorig:LeftForeArm': 'DEF-forearm.L',
    'mixamorig:LeftHand': 'DEF-hand.L',
    'mixamorig:RightShoulder': 'DEF-shoulder.R',
    'mixamorig:RightArm': 'DEF-upper_arm.R',
    'mixamorig:RightForeArm': 'DEF-forearm.R',
    'mixamorig:RightHand': 'DEF-hand.R',
    'mixamorig:LeftUpLeg': 'DEF-thigh.L',
    'mixamorig:LeftLeg': 'DEF-shin.L',
    'mixamorig:LeftFoot': 'DEF-foot.L',
    'mixamorig:LeftToeBase': 'DEF-toe.L',
    'mixamorig:RightUpLeg': 'DEF-thigh.R',
    'mixamorig:RightLeg': 'DEF-shin.R',
    'mixamorig:RightFoot': 'DEF-foot.R',
    'mixamorig:RightToeBase': 'DEF-toe.R',
}
for s, d in [('Left','L'),('Right','R')]:
    for sm, dm in [('Thumb','thumb'),('Index','f_index'),('Middle','f_middle'),('Ring','f_ring'),('Pinky','f_pinky')]:
        for k in (1,2,3):
            MAP[f'mixamorig:{s}Hand{sm}{k}'] = f'DEF-{dm}.0{k}.{d}'

CLIPS = [
    ('SwordAndShield_Idle.fbx', 'Mx_Idle', True, False),
    ('SwordAndShield_Walk.fbx', 'Mx_Walk', True, False),
    ('SwordAndShield_Run.fbx', 'Mx_Run', True, False),
    ('SwordAndShield_Slash_DownwardSlash.fbx', 'Mx_Slash_Down', False, True),
    ('SwordAndShield_Slash_CrossSlash.fbx', 'Mx_Slash_Cross', False, True),
    ('SwordAndShield_BlockIdle.fbx', 'Mx_Block_Idle', True, False),
    ('SwordAndShield_Impact_Unblocked.fbx', 'Mx_Impact', False, False),
]

def norm(v):
    n = np.linalg.norm(v); return v / n if n > 1e-12 else v

def shortest_arc(a, b):
    a = norm(np.array(a, float)); b = norm(np.array(b, float))
    c = float(np.dot(a, b))
    if c > 1 - 1e-9: return np.eye(3)
    if c < -1 + 1e-9:
        # 180 deg: pick any orthogonal axis
        ax = norm(np.cross(a, [1,0,0]) if abs(a[0]) < 0.9 else np.cross(a, [0,1,0]))
        K = np.array([[0,-ax[2],ax[1]],[ax[2],0,-ax[0]],[-ax[1],ax[0],0]])
        return np.eye(3) + 2 * K @ K
    v = np.cross(a, b); q = v / (1 + c)
    K = np.array([[0,-q[2],q[1]],[q[2],0,-q[0]],[-q[1],q[0],0]])
    return np.eye(3) + K + K @ K


def frame_align(y_t, ref_t, y_s, ref_s):
    """Rotation C mapping target rest anatomical frame (y,z,x) onto source rest anatomical frame.
    y = bone axis, ref = twist reference vector (e.g. hand index-pinky across axis) — removes rest-pose
    roll/twist difference (A-pose vs T-pose) which pure shortest-arc alignment gets wrong by ~34 deg on arms."""
    yt = norm(np.array(y_t, float)); ys = norm(np.array(y_s, float))
    zt = np.array(ref_t, float) - np.dot(ref_t, yt) * yt
    zs = np.array(ref_s, float) - np.dot(ref_s, ys) * ys
    if np.linalg.norm(zt) < 1e-6 or np.linalg.norm(zs) < 1e-6:
        return shortest_arc(yt, ys)
    zt = norm(zt); zs = norm(zs)
    xt = np.cross(yt, zt); xs = np.cross(ys, zs)
    Ft = np.stack([xt, yt, zt], axis=1)
    Fs = np.stack([xs, ys, zs], axis=1)
    return Fs @ Ft.T

def main():
    g = GlbRig(GLB)
    tgt_parent = {}
    for s, d in MAP.items():
        i = g.by_name[d]; p = g.parent.get(i); tgt_parent[d] = g.nodes[p]['name'] if p is not None else None
    # root world (static) for hips local
    root_i = g.by_name['root']; rootW = g.world(root_i)
    hipsW_rest = g.world(g.by_name['DEF-hips'])
    # leg length ratio (hip joint -> foot bone)
    def leg_len(rig, a, b): return float(np.linalg.norm(rig.world(rig.by_name[a])[:3,3] - rig.world(rig.by_name[b])[:3,3]))
    legT = leg_len(g, 'DEF-thigh.L', 'DEF-foot.L'); legS = 97.5 - 8.7
    s_scale = legT / legS
    print('legT %.4f legS %.1f scale %.4f' % (legT, legS, s_scale))
    # rest world rotations of target bones (dict name->3x3, pos)
    T0 = {}
    for s, d in MAP.items():
        W = g.world(g.by_name[d]); T0[d] = W[:3,:3].copy()
    out_clips = {}
    preview = {}
    for fn, name, loop, strip_z in CLIPS:
        c = FbxClip(MIX + fn, 'ZYX')
        n = c.nframes
        # source rest world
        Wr = c.rest_world()
        S0 = {s: Wr[c.by_name[s]][:3,:3] for s in MAP}
        dirS = {s: S0[s] @ np.array([0,1.0,0]) for s in MAP}
        dirT = {d: T0[d] @ np.array([0,1.0,0]) for d in T0}
        # anatomical twist reference vectors (world at rest)
        def sref(side, kind):
            if kind == 'hand':
                return Wr[c.by_name[f'mixamorig:{side}HandIndex1']][:3,3] - Wr[c.by_name[f'mixamorig:{side}HandPinky1']][:3,3]
            if kind == 'leg':
                return Wr[c.by_name[f'mixamorig:{side}ToeBase']][:3,3] - Wr[c.by_name[f'mixamorig:{side}Foot']][:3,3]
        def tref(side, kind):
            if kind == 'hand':
                return g.world(g.by_name[f'DEF-f_index.01.{side}'])[:3,3] - g.world(g.by_name[f'DEF-f_pinky.01.{side}'])[:3,3]
            if kind == 'leg':
                return g.world(g.by_name[f'DEF-toe.{side}'])[:3,3] - g.world(g.by_name[f'DEF-foot.{side}'])[:3,3]
        C = {}
        for s, d in MAP.items():
            side = 'Left' if '.L' in d or d.startswith('DEF-f_') and d.endswith('.L') else None
            side = 'L' if d.endswith('.L') else ('R' if d.endswith('.R') else None)
            sside = 'Left' if side == 'L' else 'Right'
            bn = d.split('.')[0]
            if bn in ('DEF-shoulder', 'DEF-upper_arm', 'DEF-forearm', 'DEF-hand', 'DEF-f_index', 'DEF-f_middle', 'DEF-f_ring', 'DEF-f_pinky', 'DEF-thumb'):
                C[s] = frame_align(dirT[d], tref(side, 'hand'), dirS[s], sref(sside, 'hand'))
            elif bn in ('DEF-thigh', 'DEF-shin'):
                C[s] = frame_align(dirT[d], tref(side, 'leg'), dirS[s], sref(sside, 'leg'))
            else:
                C[s] = shortest_arc(dirT[d], dirS[s])
        # source rest hips pos
        hips_uid = c.by_name['mixamorig:Hips']
        p_rest = Wr[hips_uid][:3,3].copy()
        frames = []
        for fi in range(n):
            W = c.world_at(fi)
            T = {}
            for s, d in MAP.items():
                S = W[c.by_name[s]][:3,:3]
                T[d] = (S @ S0[s].T) @ C[s] @ T0[d]
            # local quats bbox order: parent-first
            q = {}
            order = []
            def emit(d):
                if d in order: return
                p = tgt_parent[d]
                if p in MAP.values(): emit(p)
                order.append(d)
            for d in T0: emit(d)
            for d in order:
                pw = T[tgt_parent[d]] if (tgt_parent[d] in T) else (rootW[:3,:3] if tgt_parent[d] == 'root' else None)
                Rl = pw.T @ T[d]
                q[d] = mat_to_quat(Rl)
            # hips world pos
            psrc = W[hips_uid][:3,3].copy()
            dp = (psrc - p_rest) * s_scale
            if strip_z:
                dp[2] = (c.world_at(0)[hips_uid][:3,3][2] - p_rest[2]) * s_scale
            pw = hipsW_rest[:3,3] + dp
            pl = np.linalg.inv(rootW) @ np.append(pw, 1.0)
            frames.append((q, pl[:3], pw))
        # ---- ground contact pass: raise hips so planted foot/toe never sink below rest ground ----
        qf = [dict(fr[0]) for fr in frames]
        hipw = [fr[2].copy() for fr in frames]
        contacts = [('DEF-foot.L', 0.10), ('DEF-toe.L', 0.02), ('DEF-foot.R', 0.10), ('DEF-toe.R', 0.02)]
        def fk_worlds(qq, hip_local_world):
            Wt = {}
            def rec(d):
                if d in Wt: return Wt[d]
                i = g.by_name[d]
                M = np.eye(4); M[:3,:3] = quat_to_mat(qq[d]); M[:3,3] = g.local[i][:3,3]
                if d == 'DEF-hips': M[:3,3] = (np.linalg.inv(rootW) @ np.append(hip_local_world, 1.0))[:3]
                p = tgt_parent[d]
                if p in Wt or (p in T0):
                    Wt[d] = rec(p) @ M
                else:
                    # parent root (static)
                    rr = np.eye(4); rr[:3,:3] = rootW[:3,:3]
                    Wt[d] = rr @ M
                return Wt[d]
            for d in order: rec(d)
            return Wt
        pen = np.zeros(n)
        for fi in range(n):
            Wt = fk_worlds(qf[fi], hipw[fi])
            m = 0.0
            for bn, ry in contacts:
                y = Wt[bn][1,3]
                if ry - y > m: m = ry - y
            pen[fi] = max(0.0, m)
        # smooth (window 5) then take max with raw so no penetration remains
        sm = np.copy(pen)
        for k in range(3):
            sm2 = sm.copy()
            for fi in range(n):
                lo = max(0, fi-2); hi = min(n, fi+3)
                sm2[fi] = sm[lo:hi].mean()
            sm = sm2
        corr = np.maximum(sm, pen) + 0.002
        for fi in range(n):
            pw = frames[fi][2].copy(); pw[1] += corr[fi]
            pw2 = pw; pl = np.linalg.inv(rootW) @ np.append(pw2, 1.0)
            frames[fi] = (frames[fi][0], pl[:3], pw2)
        print(f"   ground corr: max {corr.max()*100:.1f}cm mean {corr.mean()*100:.1f}cm")
        # build per-bone track arrays with quaternion continuity
        bones = []
        prev = {}
        for d in order:
            arr = np.zeros((n,4))
            for fi in range(n):
                qq = frames[fi][0][d].copy()
                if d in prev and np.dot(prev[d], qq) < 0: qq = -qq
                prev[d] = qq
                arr[fi] = qq
            bones.append({'bone': d, 'q': [round(float(v),5) for v in arr.reshape(-1)]})
        hips_local = [[round(float(v),5) for v in frames[fi][1]] for fi in range(n)]
        dur = round(float(c.times[-1]), 4)
        out_clips[name] = {
            'name': name, 'source': fn, 'frames': n, 'fps': 30, 'duration': dur, 'loop': loop, 'inPlaceZ': strip_z,
            'bones': bones, 'hips': hips_local,
        }
        preview[name] = {'np': n}
        # print quick stats: foot heights (world) from FK of target would be better; save first/last quat diff for loops
        if loop:
            # check first vs last frame pose similarity
            diffs = [abs(float(np.dot(frames[0][0][d], frames[-1][0][d]))) for d in order]
            print(f"{name:14s} n={n} dur={dur:.3f} loop end-match min|dot|={min(diffs):.4f}")
        else:
            print(f"{name:14s} n={n} dur={dur:.3f} once")
    out = {
        'version': 10,
        'generator': 'retarget.py — Mixamo Sword And Shield (X Bot 30fps, FBX 7.7) → warrior-apose-rigged.glb (DEF-* 53 joints)',
        'method': 'world-delta + rest-direction alignment (A-pose↔T-pose corrected); hips translation scaled to leg length; attack forward-Z stripped in place',
        'hipsScale': round(s_scale, 5),
        'clips': out_clips,
    }
    outp = _os.path.join(HERE, 'knight-mixamo-retarget.json')
    import os; os.makedirs(os.path.dirname(outp), exist_ok=True)
    with open(outp, 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    print('wrote', outp, round(os.path.getsize(outp)/1024, 1), 'KB')

if __name__ == '__main__':
    main()
