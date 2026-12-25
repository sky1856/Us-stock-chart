#!/usr/bin/env python3
"""Mixamo (mixamorig:*, 65 bones, FBX 7.7) -> warrior-apose-rigged.glb (DEF-*, 53 joints) real mocap retarget — v11 (17 clips).

Method (same as v10 PR #745 — motion curves of the 7 existing clips are NOT changed):
  For every mapped bone b:
    S0_b = Mixamo rest world rotation (T-pose), S_b(t) = animated world rotation
    T0_b = DEF rest world rotation (A-pose)
    C_b  = anatomical-frame rest alignment (A-pose vs T-pose; hands/arms use index-pinky axis, legs use toe axis)
    T_b(t) = (S_b(t) * S0_b^T) * C_b * T0_b
    q_local_b(t) = T_parent_b(t)^T * T_b(t)
  Hips translation: target hips world pos = T0_hips + s*(p_src(t) - p_src_rest), s = legT/legS
  Ground contact: raise hips so planted foot/toe never sink below rest ground (5-frame smoothing + 2mm margin)
  In-place lock: hips horizontal axis locked to frame-0 target (attacks: forward Z; block transitions: Z; death: Z)
  Quantization: per-bone quaternions & hips positions stored as base64 little-endian int16 (q/32767, pos*POS_Q).
"""
import sys, json, math, base64, struct, numpy as np
import os as _os
sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from fbx_anim import FbxClip
from glb_rig import GlbRig, mat_to_quat, quat_to_mat

HERE = _os.path.dirname(_os.path.abspath(__file__))
MIX = _os.environ.get('MIXAMO_FBX_DIR', '/workspace/work/mixamo-sword-shield/')
GLB = _os.environ.get('RIG_GLB', _os.path.normpath(_os.path.join(HERE, '../../models/test/warrior-apose-rigged.glb')))
OUT_JSON = _os.environ.get('OUT_JSON', _os.path.join(HERE, 'knight-mixamo-retarget.json'))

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

# (fbx file, clip name, loop, lock)  lock: '' none | 'z' forward-Z lock | 'xz' forward+side lock
CLIPS = [
    ('SwordAndShield_Idle.fbx', 'Mx_Idle', True, ''),
    ('SwordAndShield_Walk.fbx', 'Mx_Walk', True, ''),
    ('SwordAndShield_Run.fbx', 'Mx_Run', True, ''),
    ('SwordAndShield_Slash_DownwardSlash.fbx', 'Mx_Slash_Down', False, 'z'),
    ('SwordAndShield_Slash_CrossSlash.fbx', 'Mx_Slash_Cross', False, 'z'),
    ('SwordAndShield_BlockIdle.fbx', 'Mx_Block_Idle', True, ''),
    ('SwordAndShield_Impact_Unblocked.fbx', 'Mx_Impact', False, ''),
    # ---- v11: remaining 10 Mixamo 'Sword And Shield' clips ----
    ('SwordAndShield_Slash_PowerSlash.fbx', 'Mx_Slash_Power', False, 'z'),
    ('SwordAndShield_Slash_SlashCombo.fbx', 'Mx_Slash_Combo', False, 'z'),
    ('SwordAndShield_Attack_HighAttack.fbx', 'Mx_Attack_High', False, 'xz'),   # 1.13m lateral + 2.69m forward dash -> lock both (in-place)
    ('SwordAndShield_Attack_LowAttack.fbx', 'Mx_Attack_Low', False, 'z'),
    ('SwordAndShield_Casting_SpellCasting.fbx', 'Mx_Cast_Spell', False, ''),
    ('SwordAndShield_Death_FallingBack.fbx', 'Mx_Death_Back', False, 'z'),
    ('SwordAndShield_Block_IdleToBlock.fbx', 'Mx_Block_Enter', False, 'z'),
    ('SwordAndShield_Block_BlockToIdle.fbx', 'Mx_Block_Exit', False, 'z'),
    ('SwordAndShield_Impact_Blocked.fbx', 'Mx_Impact_Blocked', False, ''),
    ('SwordAndShield_Impact_Head.fbx', 'Mx_Impact_Head', False, ''),
]

QMAX = 32767
POS_Q = 20000.0   # 1/20000 m = 0.05 mm


def norm(v):
    n = np.linalg.norm(v); return v / n if n > 1e-12 else v

def shortest_arc(a, b):
    a = norm(np.array(a, float)); b = norm(np.array(b, float))
    c = float(np.dot(a, b))
    if c > 1 - 1e-9: return np.eye(3)
    if c < -1 + 1e-9:
        ax = norm(np.cross(a, [1,0,0]) if abs(a[0]) < 0.9 else np.cross(a, [0,1,0]))
        K = np.array([[0,-ax[2],ax[1]],[ax[2],0,-ax[0]],[-ax[1],ax[0],0]])
        return np.eye(3) + 2 * K @ K
    v = np.cross(a, b); q = v / (1 + c)
    K = np.array([[0,-q[2],q[1]],[q[2],0,-q[0]],[-q[1],q[0],0]])
    return np.eye(3) + K + K @ K


def frame_align(y_t, ref_t, y_s, ref_s):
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


def b64_i16(arr):
    """float array -> base64 of little-endian int16 (rounded to nearest, clipped)."""
    a = np.asarray(arr, dtype=np.float64).reshape(-1)
    i = np.clip(np.round(a), -32768, 32767).astype('<i2')
    return base64.b64encode(i.tobytes()).decode('ascii')


def encode_quat(q):     # q in [-1,1]
    return b64_i16(q * QMAX)


def encode_pos(p):      # p in meters
    return b64_i16(p * POS_Q)


L_FINGER_KEEP = 0.45    # v11: 왼손(방패 팔)은 방패가 전완 스트랩이라 손가락을 주먹으로 꽉 쥐는 모캡 그립을 45%만 남긴다
                        #      (저폴리 손이 뭉개져 '손목 핀치'로 보이던 문제 — IMG_3612. 오른손 검 그립은 그대로)


def is_l_finger(name):
    if not name.endswith('.L'):
        return False
    return name.split('.')[0] in ('DEF-f_index', 'DEF-f_middle', 'DEF-f_ring', 'DEF-f_pinky', 'DEF-thumb')


def slerp(a, b, t):
    a = np.asarray(a, float); b = np.asarray(b, float)
    dot = float(a @ b)
    if dot < 0:
        b = -b; dot = -dot
    if dot > 0.9995:
        r = a + t * (b - a); return r / np.linalg.norm(r)
    th = math.acos(max(-1.0, min(1.0, dot))); sn = math.sin(th)
    return (math.sin((1 - t) * th) * a + math.sin(t * th) * b) / sn


def main():
    g = GlbRig(GLB)
    tgt_parent = {}
    for s, d in MAP.items():
        i = g.by_name[d]; p = g.parent.get(i); tgt_parent[d] = g.nodes[p]['name'] if p is not None else None
    root_i = g.by_name['root']; rootW = g.world(root_i)
    hipsW_rest = g.world(g.by_name['DEF-hips'])
    def leg_len(rig, a, b): return float(np.linalg.norm(rig.world(rig.by_name[a])[:3,3] - rig.world(rig.by_name[b])[:3,3]))
    legT = leg_len(g, 'DEF-thigh.L', 'DEF-foot.L'); legS = 97.5 - 8.7
    s_scale = legT / legS
    print('legT %.4f legS %.1f scale %.4f' % (legT, legS, s_scale))
    T0 = {}
    for s, d in MAP.items():
        W = g.world(g.by_name[d]); T0[d] = W[:3,:3].copy()
    out_clips = {}
    stats = {}
    for fn, name, loop, lock in CLIPS:
        c = FbxClip(MIX + fn, 'ZYX')
        n = c.nframes
        Wr = c.rest_world()
        S0 = {s: Wr[c.by_name[s]][:3,:3] for s in MAP}
        dirS = {s: S0[s] @ np.array([0,1.0,0]) for s in MAP}
        dirT = {d: T0[d] @ np.array([0,1.0,0]) for d in T0}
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
            side = 'L' if d.endswith('.L') else ('R' if d.endswith('.R') else None)
            sside = 'Left' if side == 'L' else 'Right'
            bn = d.split('.')[0]
            if bn in ('DEF-shoulder', 'DEF-upper_arm', 'DEF-forearm', 'DEF-hand', 'DEF-f_index', 'DEF-f_middle', 'DEF-f_ring', 'DEF-f_pinky', 'DEF-thumb'):
                C[s] = frame_align(dirT[d], tref(side, 'hand'), dirS[s], sref(sside, 'hand'))
            elif bn in ('DEF-thigh', 'DEF-shin'):
                C[s] = frame_align(dirT[d], tref(side, 'leg'), dirS[s], sref(sside, 'leg'))
            else:
                C[s] = shortest_arc(dirT[d], dirS[s])
        hips_uid = c.by_name['mixamorig:Hips']
        p_rest = Wr[hips_uid][:3,3].copy()
        z0 = (c.world_at(0)[hips_uid][:3,3][2] - p_rest[2]) * s_scale
        x0 = (c.world_at(0)[hips_uid][:3,3][0] - p_rest[0]) * s_scale
        frames = []
        for fi in range(n):
            W = c.world_at(fi)
            T = {}
            for s, d in MAP.items():
                S = W[c.by_name[s]][:3,:3]
                T[d] = (S @ S0[s].T) @ C[s] @ T0[d]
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
            psrc = W[hips_uid][:3,3].copy()
            dp = (psrc - p_rest) * s_scale
            if 'z' in lock: dp[2] = z0
            if 'x' in lock: dp[0] = x0
            pw = hipsW_rest[:3,3] + dp
            pl = np.linalg.inv(rootW) @ np.append(pw, 1.0)
            frames.append((q, pl[:3], pw))
        # ---- ground contact pass ----
        qf = [dict(fr[0]) for fr in frames]
        hipw = [fr[2].copy() for fr in frames]
        contacts = [('DEF-foot.L', 0.10), ('DEF-toe.L', 0.02), ('DEF-foot.R', 0.10), ('DEF-toe.R', 0.02)]
        if name == 'Mx_Death_Back':
            # lying on the back: also keep pelvis / mid-spine / shoulders / head above the floor
            contacts += [('DEF-hips', 0.115), ('DEF-spine.002', 0.12), ('DEF-spine.003', 0.14), ('DEF-neck', 0.13), ('DEF-head', 0.11)]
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
            pl = np.linalg.inv(rootW) @ np.append(pw, 1.0)
            frames[fi] = (frames[fi][0], pl[:3], pw)
        # ---- diagnostics: lowest bones after correction ----
        lows = {}
        for fi in range(n):
            Wt = fk_worlds(qf[fi], frames[fi][2])
            for bn in ('DEF-hips', 'DEF-spine.003', 'DEF-head', 'DEF-foot.L', 'DEF-toe.L', 'DEF-foot.R', 'DEF-toe.R'):
                y = Wt[bn][1,3]
                if bn not in lows or y < lows[bn]: lows[bn] = y
        # ---- per-bone track arrays with quaternion continuity ----
        bones = []
        prev = {}
        for d in order:
            arr = np.zeros((n,4))
            for fi in range(n):
                qq = frames[fi][0][d].copy()
                if d in prev and np.dot(prev[d], qq) < 0: qq = -qq
                prev[d] = qq
                arr[fi] = qq
            if is_l_finger(d):
                qr = np.array(g.nodes[g.by_name[d]].get('rotation', [0, 0, 0, 1]), float)
                out_a = np.zeros_like(arr)
                for fi in range(n):
                    out_a[fi] = slerp(qr, arr[fi], L_FINGER_KEEP)
                arr = out_a
            bones.append({'bone': d, 'q': encode_quat(arr.reshape(-1))})
        hips_local = np.array([frames[fi][1] for fi in range(n)], dtype=np.float64)
        dur = round(float(c.times[-1]), 4)
        out_clips[name] = {
            'name': name, 'source': fn, 'frames': n, 'fps': 30, 'duration': dur, 'loop': loop, 'lock': lock or 'none',
            'inPlaceZ': ('z' in lock),
            'bones': bones, 'hips': encode_pos(hips_local.reshape(-1)),
        }
        stats[name] = {'n': n, 'dur': dur, 'corr_max_cm': round(float(corr.max()) * 100, 2),
                       'lows': {k: round(v, 3) for k, v in lows.items()},
                       'hips_x': [round(float(hips_local[:,0].min()),3), round(float(hips_local[:,0].max()),3)],
                       'hips_z': [round(float(hips_local[:,2].min()),3), round(float(hips_local[:,2].max()),3)],
                       'hips_y': [round(float(hips_local[:,1].min()),3), round(float(hips_local[:,1].max()),3)]}
        if loop:
            diffs = [abs(float(np.dot(frames[0][0][d], frames[-1][0][d]))) for d in order]
            print(f"{name:16s} n={n:3d} dur={dur:.3f} loop  end-match min|dot|={min(diffs):.4f}  corr max {corr.max()*100:.1f}cm")
        else:
            print(f"{name:16s} n={n:3d} dur={dur:.3f} once  lock={lock or '-':2s} corr max {corr.max()*100:.1f}cm  lows hips {lows['DEF-hips']:.3f} head {lows['DEF-head']:.3f} toeL {lows['DEF-toe.L']:.3f}")
    out = {
        'version': 11,
        'generator': 'retarget.py — Mixamo Sword And Shield (X Bot 30fps, FBX 7.7) → warrior-apose-rigged.glb (DEF-* 53 joints)',
        'method': 'world-delta + anatomical rest-frame alignment (A-pose↔T-pose); hips scaled to leg length; ground-contact clamp; attacks in-place lock; int16-quantized quats/hips',
        'hipsScale': round(s_scale, 5),
        'qScale': QMAX, 'posScale': POS_Q, 'enc': 'b64-i16le',
        'clips': out_clips,
    }
    import os; os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)
    with open(OUT_JSON, 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    print('wrote', OUT_JSON, round(os.path.getsize(OUT_JSON)/1024, 1), 'KB')
    json.dump(stats, open(OUT_JSON + '.stats.json', 'w'), indent=1)


if __name__ == '__main__':
    main()
