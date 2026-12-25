import struct, json, numpy as np, math, sys

def quat_to_mat(q):
    x,y,z,w = q
    n = math.sqrt(x*x+y*y+z*z+w*w); x,y,z,w = x/n,y/n,z/n,w/n
    return np.array([
        [1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)],
        [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)],
        [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])

def mat_to_quat(R):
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
    q = np.array([x,y,z,w]); return q/np.linalg.norm(q)

class GlbRig:
    def __init__(self, path):
        b = open(path,'rb').read()
        magic, ver, length = struct.unpack_from('<III', b, 0)
        off = 12; chunks = []
        while off < length:
            clen, ctype = struct.unpack_from('<II', b, off); off += 8
            chunks.append((ctype, b[off:off+clen])); off += clen
        self.j = json.loads(chunks[0][1].decode('utf8'))
        self.nodes = self.j['nodes']
        self.parent = {}
        for i, n in enumerate(self.nodes):
            for c in n.get('children', []): self.parent[c] = i
        self.by_name = {n.get('name'): i for i, n in enumerate(self.nodes)}
        # local mats
        self.local = {}
        for i, n in enumerate(self.nodes):
            M = np.eye(4)
            if 'rotation' in n: M[:3,:3] = quat_to_mat(n['rotation'])
            if 'scale' in n: M[:3,:3] = M[:3,:3] @ np.diag(n['scale'])
            if 'translation' in n: M[:3,3] = n['translation']
            self.local[i] = M
        self._world = {}
    def world(self, i):
        if i in self._world: return self._world[i]
        p = self.parent.get(i)
        W = (self.world(p) @ self.local[i]) if p is not None else self.local[i]
        self._world[i] = W
        return W

if __name__ == '__main__':
    g = GlbRig(__import__('os').path.normpath(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)), '../../models/test/warrior-apose-rigged.glb')))
    for nm in ['root','DEF-hips','DEF-spine.001','DEF-spine.002','DEF-spine.003','DEF-neck','DEF-head','DEF-shoulder.L','DEF-upper_arm.L','DEF-forearm.L','DEF-hand.L','DEF-shoulder.R','DEF-upper_arm.R','DEF-forearm.R','DEF-hand.R','DEF-thigh.L','DEF-shin.L','DEF-foot.L','DEF-toe.L','DEF-f_index.01.L','DEF-f_pinky.01.L','DEF-thumb.01.L','DEF-f_index.01.R','DEF-f_pinky.01.R','DEF-thumb.01.R']:
        i = g.by_name[nm]; W = g.world(i)
        print(f"{nm:20s} pos={np.round(W[:3,3],3)} Y={np.round(W[:3,1],2)} X={np.round(W[:3,0],2)} Z={np.round(W[:3,2],2)}")
