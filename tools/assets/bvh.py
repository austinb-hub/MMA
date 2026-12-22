"""CMU motion capture (BVH) reader: 120 fps in, 60 fps world joint positions and rotations out, metres, +Y up."""
import glob, os, sys, functools
import numpy as np
CMU = os.environ.get('CMU_DATA', '/home/claude/assets_src/cmu/data')
SCALE = 0.0254 / 0.45  # the BVH conversion keeps CMU's units: inches / 0.45

def euler(axis, a):
    c, s, o, z = np.cos(a), np.sin(a), np.ones_like(a), np.zeros_like(a)
    m = {'X': [[o, z, z], [z, c, -s], [z, s, c]], 'Y': [[c, z, s], [z, o, z], [-s, z, c]], 'Z': [[c, -s, z], [s, c, z], [z, z, o]]}[axis]
    return np.moveaxis(np.array(m), -1, 0)

@functools.lru_cache(8)
def load(clip, step=2):
    path = glob.glob(f'{CMU}/*/{clip}.bvh')[0]; L = open(path).read().split('\n'); names, par, off, chan, stack = [], [], [], [], []; i = 0
    while not L[i].startswith('MOTION'):
        t = L[i].split()
        if t and t[0] in ('ROOT', 'JOINT'): par.append(stack[-1] if stack else -1); names.append(t[1]); off.append(None); chan.append([]); cur = len(names) - 1
        elif t and t[0] == 'End': cur = None
        elif t and t[0] == '{': stack.append(cur)
        elif t and t[0] == '}': stack.pop()
        elif t and t[0] == 'OFFSET' and stack[-1] is not None: off[stack[-1]] = [float(x) for x in t[1:4]]
        elif t and t[0] == 'CHANNELS': chan[stack[-1]] = t[2:]
        i += 1
    n = int(L[i + 1].split()[1]); D = np.array([[float(x) for x in l.split()] for l in L[i + 3:i + 3 + n]])[::step]
    P, R, c = [], [], 0
    for j, nm in enumerate(names):
        r = np.broadcast_to(np.eye(3), (len(D), 3, 3)); o = np.broadcast_to(np.array(off[j]), (len(D), 3)).copy()
        for ch in chan[j]:
            if ch.endswith('position'): o[:, 'XYZ'.index(ch[0])] = D[:, c]
            else: r = r @ euler(ch[0], np.radians(D[:, c]))
            c += 1
        if par[j] < 0: P.append(o); R.append(r)
        else: P.append(P[par[j]] + (R[par[j]] @ o[..., None])[..., 0]); R.append(R[par[j]] @ r)
    return names, np.array(P).transpose(1, 0, 2) * SCALE, np.array(R).transpose(1, 0, 2, 3)
if __name__ == '__main__':
    n, P, R = load(sys.argv[1]); print(len(P), 'frames at 60 fps'); print(dict(zip(n, P[60].round(2).tolist())))
