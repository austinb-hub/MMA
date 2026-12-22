"""Stage 2: cut strikes out of the CMU takes. Each becomes 33 samples: 16 from launch to contact, 1 at contact, 16 back to guard,
in the size-free description of retarget.py, always stored as thrown by a left-lead (orthodox) fighter: lead strikes left, rear strikes right.
usage: python3 tools/assets/clips.py  -> public/assets/motion/clips.json"""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bvh, retarget
OUT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/assets/motion'))
N = 16
# name: list of takes (clip, contact frame at 60 fps, limb L/R hand l/r foot). Several takes are averaged, which removes one-off wobble.
TAKES = {
 'jab': [('14_02', 1528, 'L'), ('14_02', 1887, 'L'), ('14_01', 1532, 'L'), ('80_10', 230, 'L')],
 'cross': [('13_17', 1310, 'R'), ('13_17', 1684, 'R'), ('14_02', 1411, 'R'), ('14_03', 881, 'R')],
 'leadHook': [('14_01', 1458, 'L'), ('14_02', 994, 'L')],
 'rearHook': [('14_03', 1245, 'R'), ('14_03', 1788, 'R'), ('14_02', 1116, 'R')],
 'overhand': [('14_02', 2232, 'R'), ('14_01', 2244, 'R')],
 'leadUpper': [('14_01', 829, 'L')],
 'rearUpper': [('14_03', 713, 'R'), ('14_02', 896, 'R')],
 'leadBody': [('14_01', 1187, 'L')],
 'roundR': [('135_07', 387, 'r'), ('135_07', 60, 'r')], 'roundL': [('135_07', 222, 'l'), ('135_07', 563, 'l')],
 'frontR': [('135_04', 406, 'r'), ('144_05', 401, 'r')], 'frontL': [('135_04', 292, 'l'), ('144_09', 451, 'l')],
 'sideR': [('135_11', 304, 'r'), ('135_11', 442, 'r')],
}
LIMB = {'L': 'LeftHand', 'R': 'RightHand', 'l': 'LeftFoot', 'r': 'RightFoot'}

def cut(clip, f, limb):
    n, P, R = bvh.load(clip); ix = {k: i for i, k in enumerate(n)}; e, hip = P[:, ix[LIMB[limb]]], P[:, ix['Hips']]
    foot = limb in 'lr'; d = e[f] - hip[f]; heading = np.arctan2(d[0], d[2])
    v = np.gradient(e if foot else e - hip, axis=0) * 60; sp = np.linalg.norm(v, axis=1)
    lim = (55 if foot else 26); pk = max(range(max(1, f - lim), f + 1), key=lambda k: sp[k]); a = pk
    thr = sp[pk] * (.10 if foot else .2)
    while a > max(1, f - lim) and sp[a] > thr: a -= 1
    b = f + (12 if foot else 6); tail = f + (60 if foot else 34)
    while b < min(tail, len(P) - 2) and not (sp[b] < thr * 1.3 and b > f + (24 if foot else 14)): b += 1
    fr = retarget.frames(clip, a, b + 1, heading); m = b + 1 - a; c = f - a
    # sample evenly in time on both sides of contact
    t = np.concatenate([np.linspace(0, c, N + 1), np.linspace(c, m - 1, N + 1)[1:]])
    out = {}
    for k, v_ in fr.items():
        i0 = np.floor(t).astype(int).clip(0, m - 1); i1 = np.minimum(i0 + 1, m - 1); w = (t - i0)[:, None]
        if v_.shape[-1] == 4:  # keep neighbouring quaternions in the same hemisphere before interpolating
            v_ = v_.copy()
            for j in range(1, len(v_)):
                if (v_[j] * v_[j - 1]).sum() < 0: v_[j] *= -1
            if v_[0, 3] < 0: v_ = -v_
        out[k] = v_[i0] * (1 - w) + v_[i1] * w
    return out, c, m - 1 - c

def main():
    os.makedirs(OUT, exist_ok=True); C = {}
    for name, takes in TAKES.items():
        acc, info = None, []
        for clip, f, limb in takes:
            o, pre, post = cut(clip, f, limb); info.append((clip, f, pre, post))
            if acc is None: acc = {k: v.copy() for k, v in o.items()}; continue
            for k, v in o.items():
                if v.shape[-1] == 4: v = v * np.where((v * acc[k]).sum(-1, keepdims=True) < 0, -1, 1)
                acc[k] += v
        for k in acc:
            acc[k] = acc[k] / len(takes)
            if acc[k].shape[-1] == 4 or k[:2] in ('hp', 'fp', 'fd'): acc[k] = retarget.unit(acc[k])
        keep = ['pelvis', 'pq', 'cq', 'hL', 'hR', 'hpL', 'hpR', 'fL', 'fR', 'fpL', 'fpR', 'fwL', 'fwR', 'fdL', 'fdR', 'fqL', 'fqR']
        C[name] = {k: np.round(acc[k], 3).tolist() for k in keep}; print(name, info)
    json.dump(dict(n=N, clips=C), open(f'{OUT}/clips.json', 'w'), separators=(',', ':')); print(os.path.getsize(f'{OUT}/clips.json') // 1024, 'KB')
main()
