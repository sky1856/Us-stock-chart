import sys, math, struct
import numpy as np
import os as _os
sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from fbxlib import parse_fbx, find

TICKS = 46186158000.0

def euler_mat(v, order='XYZ'):
    # v in degrees; order 'XYZ' meaning XYZ euler convention -> need decide multiplication
    x, y, z = [math.radians(a) for a in v]
    cx, sx = math.cos(x), math.sin(x); cy, sy = math.cos(y), math.sin(y); cz, sz = math.cos(z), math.sin(z)
    Rx = np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])
    Ry = np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])
    Rz = np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]])
    if order == 'XYZ':
        return Rx @ Ry @ Rz   # intrinsic? test
    if order == 'ZYX':
        return Rz @ Ry @ Rx
    if order == 'XZY':
        return Rx @ Rz @ Ry
    raise ValueError

def quat_from_mat(R):
    t = np.trace(R)
    if t > 0:
        s = math.sqrt(t + 1.0) * 2
        w = 0.25 * s; x = (R[2,1]-R[1,2])/s; y = (R[0,2]-R[2,0])/s; z = (R[1,0]-R[0,1])/s
    elif R[0,0] > R[1,1] and R[0,0] > R[2,2]:
        s = math.sqrt(1.0 + R[0,0] - R[1,1] - R[2,2]) * 2
        w = (R[2,1]-R[1,2])/s; x = 0.25 * s; y = (R[0,1]+R[1,0])/s; z = (R[0,2]+R[2,0])/s
    elif R[1,1] > R[2,2]:
        s = math.sqrt(1.0 + R[1,1] - R[0,0] - R[2,2]) * 2
        w = (R[0,2]-R[2,0])/s; x = (R[0,1]+R[1,0])/s; y = 0.25 * s; z = (R[1,2]+R[2,1])/s
    else:
        s = math.sqrt(1.0 + R[2,2] - R[0,0] - R[1,1]) * 2
        w = (R[1,0]-R[0,1])/s; x = (R[0,2]+R[2,0])/s; y = (R[1,2]+R[2,1])/s; z = 0.25 * s
    q = np.array([x,y,z,w]); n = np.linalg.norm(q)
    return q/n

class FbxClip:
    def __init__(self, path, euler_order='XYZ'):
        ver, root, nodes, models, parent, children = parse_fbx(path)
        self.models = models; self.parent = parent
        self.euler_order = euler_order
        # name -> uid
        self.by_name = {m['name']: uid for uid, m in models.items()}
        # rest locals
        self.rest = {}
        for uid, m in models.items():
            p = m['props']
            T = np.array(p.get('Lcl Translation', [0,0,0]), dtype=float)
            R = np.array(p.get('Lcl Rotation', [0,0,0]), dtype=float)
            Pre = np.array(p.get('PreRotation', [0,0,0]), dtype=float)
            self.rest[uid] = (T, Pre, R)
        # curves
        ids = {n['props'][0]: n for n in nodes if n['name'] in ('Model','AnimationCurveNode','AnimationCurve') and isinstance(n['props'][0], int)}
        cn_owner = {}   # curve node -> (model uid, prop)
        for n in nodes:
            if n['name'] != 'C': continue
            c = n['props']
            if c[0] == 'OP':
                ch = ids.get(c[1]); pa = ids.get(c[2])
                if ch is None or pa is None: continue
                if ch['name'] == 'AnimationCurveNode' and pa['name'] == 'Model':
                    cn_owner[c[1]] = (c[2], c[3])   # weird: parent id is model? check
        # Actually in FBX: 'OP' child curveNode -> parent model using c[2]=model uid, c[3]=prop name
        # and curve -> curveNode with c[2]=curveNode, c[3]='d|X'
        self.curve_map = {}  # (model_uid, prop) -> {axis: (times, values)}
        self.times = None
        for n in nodes:
            if n['name'] != 'C': continue
            c = n['props']
            if c[0] != 'OP': continue
            ch = ids.get(c[1]); pa = ids.get(c[2])
            if ch is None or pa is None: continue
            if ch['name'] == 'AnimationCurve' and pa['name'] == 'AnimationCurveNode':
                cn = pa['props'][0]; axis = c[3]
                if cn not in cn_owner: continue
                muid, prop = cn_owner[cn]
                kt = find(ch, 'KeyTime'); kv = find(ch, 'KeyValueFloat')
                if not kt or not kv: continue
                t = np.array(kt[0]['props'][0], dtype=np.float64) / TICKS
                v = np.array(kv[0]['props'][0], dtype=np.float64)
                if axis in ('d|X','d|Y','d|Z'):
                    ax = axis[-1]
                    self.curve_map.setdefault((muid, prop), {})[ax] = (t, v)
        self.names = list(self.by_name.keys())
        if not self.curve_map: raise ValueError('no curves')
        # master timeline = full 30fps uniform grid over the clip duration.
        # Longbow pack (Pro Longbow Pack) FBX files carry keyframe-reduced *connected* curves
        # (e.g. 57 keys over 154 frames; irregular key times) while the unreduced 30fps curves sit in
        # Objects as unconnected leftovers. The FBX node order puts a sparse curve first, so the old
        # 'first curve wins' rule produced an 11fps timeline. Take the clip end from ALL curves and
        # resample every channel on the 30fps grid (knight SwordAndShield FBX: all curves already 30fps
        # uniform -> identical output to before).
        t_end = 0.0
        for n in nodes:
            if n['name'] != 'AnimationCurve': continue
            kt = find(n, 'KeyTime')
            if not kt or not kt[0]['props'][0]: continue
            t_end = max(t_end, float(kt[0]['props'][0][-1]) / TICKS)
        self.times = np.linspace(0.0, t_end, int(round(t_end * 30.0)) + 1)
        self.nframes = len(self.times)
        self.fps = 1.0 / np.mean(np.diff(self.times)) if len(self.times) > 1 else 30.0

    def rest_world(self):
        W = {}
        def rec(uid):
            if uid in W: return W[uid]
            loc = self.rest_local(uid)
            par = self.parent.get(uid)
            if par in self.models:
                Pw = rec(par)
                W[uid] = Pw @ loc
            else:
                W[uid] = loc
            return W[uid]
        for uid in self.models: rec(uid)
        return W

    def rest_local(self, uid):
        T, Pre, R = self.rest[uid]
        M = np.eye(4)
        Rm = euler_mat(Pre, self.euler_order) @ euler_mat(R, self.euler_order)
        M[:3,:3] = Rm; M[:3,3] = T
        return M

    def _val(self, prop, uid, fi, default):
        pr = self.curve_map.get((uid, prop))
        if not pr: return np.array(default, dtype=float)
        out = np.zeros(3)
        t = self.times[fi]
        for k, a in enumerate('XYZ'):
            if a in pr:
                ta, va = pr[a]
                out[k] = float(np.interp(t, ta, va)) if len(ta) > 1 else float(va[0])
            else:
                out[k] = default[k]
        return out

    def local_at(self, uid, fi):
        T, Pre, R = self.rest[uid]
        rr = self._val('Lcl Rotation', uid, fi, R)
        tt = self._val('Lcl Translation', uid, fi, T)
        M = np.eye(4)
        M[:3,:3] = euler_mat(Pre, self.euler_order) @ euler_mat(rr, self.euler_order)
        M[:3,3] = tt
        return M

    def world_at(self, fi):
        W = {}
        def rec(uid):
            if uid in W: return W[uid]
            loc = self.local_at(uid, fi)
            par = self.parent.get(uid)
            W[uid] = (rec(par) @ loc) if par in self.models else loc
            return W[uid]
        for uid in self.models: rec(uid)
        return W

if __name__ == '__main__':
    p = '/workspace/work/mixamo-sword-shield/SwordAndShield_Idle.fbx'
    for order in ('XYZ','ZYX'):
        c = FbxClip(p, order)
        W = c.rest_world()
        print("order", order, "frames", c.nframes, "fps", round(c.fps,3), "times", c.times[:2], c.times[-1])
        for nm in ['mixamorig:Hips','mixamorig:Spine2','mixamorig:Neck','mixamorig:Head','mixamorig:LeftArm','mixamorig:LeftForeArm','mixamorig:LeftHand','mixamorig:RightArm','mixamorig:RightHand','mixamorig:LeftUpLeg','mixamorig:LeftFoot','mixamorig:LeftToeBase','mixamorig:RightHandIndex1']:
            m = W[c.by_name[nm]]
            print(f"  {nm:28s} pos={np.round(m[:3,3],1)}  Ydir={np.round(m[:3,1],2)} Xdir={np.round(m[:3,0],2)}")
