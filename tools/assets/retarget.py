"""Mocap frame -> size-free description of a pose, in a frame that looks along `heading`.
Trunk as rotations; hands and feet as offsets from shoulder and hip in units of limb length, so any body can wear them."""
import json, sys
import numpy as np
import bvh

def quat(R):
    """(...,3,3) -> (...,4) xyzw"""
    from scipy.spatial.transform import Rotation as Rr
    return Rr.from_matrix(R.reshape(-1, 3, 3)).as_quat().reshape(R.shape[:-2] + (4,))
def unit(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)

def frames(clip, a, b, heading=None, origin=None, step=2):
    """heading: yaw (radians, 0 = +Z, toward +X) to call 'forward'. Default: mean pelvis facing."""
    n, P, R = bvh.load(clip, step); ix = {k: i for i, k in enumerate(n)}; rest = R[0]  # T-pose
    rel = lambda j: R[a:b, ix[j]] @ rest[ix[j]].T
    J = lambda j: P[a:b, ix[j]]
    hips, chest, head = rel('Hips'), rel('Spine1'), rel('Head')
    if heading is None: f = hips[:, :, 2].mean(0); heading = np.arctan2(f[0], f[2])
    c, s = np.cos(-heading), np.sin(-heading); H = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    floor = min(P[:, ix['LeftToeBase'], 1].min(), P[:, ix['RightToeBase'], 1].min())
    pel = (J('LeftUpLeg') + J('RightUpLeg')) / 2; o = pel[0] * [1, 0, 1] if origin is None else origin
    leg = lambda S: np.linalg.norm(P[0, ix[S + 'UpLeg']] - P[0, ix[S + 'Leg']]) + np.linalg.norm(P[0, ix[S + 'Leg']] - P[0, ix[S + 'Foot']])
    arm = lambda S: np.linalg.norm(P[0, ix[S + 'Arm']] - P[0, ix[S + 'ForeArm']]) + np.linalg.norm(P[0, ix[S + 'ForeArm']] - P[0, ix[S + 'Hand']])
    LL = (leg('Left') + leg('Right')) / 2; rot = lambda v: v @ H.T
    out = dict(pelvis=rot((pel - o - [0, floor, 0])) / LL, pq=quat(H @ hips), cq=quat(H @ chest), hq=quat(H @ head))
    for k, S in (('L', 'Left'), ('R', 'Right')):
        sh, el, w, hp, kn, an, toe = (J(S + x) for x in ('Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'ToeBase'))
        def pole(r, m, e): d = unit(e - r); q = m - r; q = q - (q * d).sum(-1, keepdims=True) * d; return rot(unit(q))
        out['h' + k] = rot(w - sh) / arm(S); out['hp' + k] = pole(sh, el, w); out['f' + k] = rot(an - hp) / LL; out['fp' + k] = pole(hp, kn, an)
        out['fw' + k] = rot(an - o - [0, floor, 0]) / LL; out['fd' + k] = rot(unit(toe - an)); F = rel(S + 'Foot'); out['fq' + k] = quat(H @ F)
        out['hq' + k] = quat(H @ rel(S + 'Hand'))
    return out
def js(o): return {k: np.round(v, 4).tolist() for k, v in o.items()}
if __name__ == '__main__':
    clip, a, b = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); print(json.dumps(js(frames(clip, a, b, float(sys.argv[4]) if len(sys.argv) > 4 else None))))
