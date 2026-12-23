"""The same joint angles as joints.ts, read from captured people (CMU takes), to see what boxers and kickers really use.
python3 tools/probe/joints_cmu.py [take ...]   Positions only, so rolls of arm and leg are counted where elbow or knee is bent by more than 25 degrees."""
import os, sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../assets')); import bvh
BOX = ['13_17', '13_18', '14_01', '14_02', '14_03', '15_13', '17_10', '80_10']; KICK = ['135_01', '135_02', '135_03', '135_04', '135_05', '135_06', '135_07', '135_08', '135_09', '135_10', '135_11', '144_05', '144_09']
D = np.degrees
def unit(a): return a / np.maximum(1e-9, np.linalg.norm(a, axis=-1, keepdims=True))
def dot(a, b): return (a * b).sum(-1, keepdims=True)
def perp(a, n): return unit(a - n * dot(a, n))
def arc(a, b, v):  # shortest rotation taking a to b, applied to v
    c = np.cross(a, b); d = dot(a, b); return v + np.cross(c, v) + np.cross(c, np.cross(c, v)) / np.maximum(1e-6, 1 + d)
def frame(x, y): x = unit(x); y = perp(y, x); return np.stack([x, y, np.cross(x, y)], -1)
def inv(F, v): return np.einsum('tji,tj->ti', F, v)
def read(take):
    n, P, R = bvh.load(take); ix = {k: i for i, k in enumerate(n)}; p = lambda k: P[:, ix[k]]; r = lambda k: R[:, ix[k]]; T = len(P); o = {}
    hips = frame(p('LeftUpLeg') - p('RightUpLeg'), p('Spine1') - (p('LeftUpLeg') + p('RightUpLeg')) / 2); chest = frame(p('LeftArm') - p('RightArm'), p('Neck1') - p('Spine'))
    up = np.broadcast_to([0., 1, 0], (T, 3)); q = np.einsum('tji,tjk->tik', hips, chest); g = q[:, :, 1]; a = np.arctan2(np.hypot(g[:, 0], g[:, 2]), g[:, 1]); l = np.maximum(1e-9, np.hypot(g[:, 0], g[:, 2])); o['back bend'] = D(g[:, 2] / l * a); o['back side'] = D(g[:, 0] / l * a); o['back turn'] = D(np.arctan2(q[:, 0, 2] - q[:, 2, 0], q[:, 0, 0] + q[:, 2, 2]))
    # head: rotation of the head bone against the upper back as recorded, zeroed on the take's own median
    q = np.einsum('tji,tjk->tik', r('Spine1'), r('Head')); m = np.median(q, axis=0); u, _, w = np.linalg.svd(m); q = np.einsum('tij,kj->tik', q, u @ w); g = q[:, :, 1]; a = np.arctan2(np.hypot(g[:, 0], g[:, 2]), g[:, 1]); l = np.maximum(1e-9, np.hypot(g[:, 0], g[:, 2])); o['neck bend*'] = D(g[:, 2] / l * a); o['neck side*'] = D(g[:, 0] / l * a); o['neck turn*'] = D(np.arctan2(q[:, 0, 2] - q[:, 2, 0], q[:, 0, 0] + q[:, 2, 2]))
    for s, e in (('Left', 1), ('Right', -1)):
        put = lambda k, v: o.setdefault(k, []).append(v); S, E, W = p(s + 'Arm'), p(s + 'ForeArm'), p(s + 'Hand'); d = inv(chest, unit(E - S)); f = inv(chest, unit(W - E)); bend = D(np.arccos(np.clip(dot(d, f), -1, 1)))[:, 0]
        put('elbow', bend); put('shoulder raise', D(np.arccos(np.clip(-d[:, 1], -1, 1)))); put('shoulder behind', D(np.arcsin(np.clip(-d[:, 2], -1, 1)))); put('shoulder across', D(np.arcsin(np.clip(-d[:, 0] * e, -1, 1))))
        z = np.array([-e * np.sin(np.radians(35)), np.cos(np.radians(35)), 0.]) * np.ones((T, 1)); z = arc(np.array([0., 0, 1]) * np.ones((T, 1)), d, z); f = perp(f, d); roll = D(np.arctan2(dot(np.cross(z, f), d), dot(z, f)))[:, 0] * e; put('shoulder roll', np.where((bend > 25) & (bend < 160), roll, np.nan))
        H, K, F = p(s + 'UpLeg'), p(s + 'Leg'), p(s + 'Foot'); d = inv(hips, unit(K - H)); f = inv(hips, unit(F - K)); bend = D(np.arccos(np.clip(dot(d, f), -1, 1)))[:, 0]
        put('knee', bend); put('hip raise', D(np.arccos(np.clip(-d[:, 1], -1, 1)))); put('hip behind', D(np.arcsin(np.clip(-d[:, 2], -1, 1)))); put('hip out', D(np.arcsin(np.clip(d[:, 0] * e, -1, 1))))
        z = arc(np.array([0., -1, 0]) * np.ones((T, 1)), d, np.array([0., 0, -1]) * np.ones((T, 1))); f = perp(f, d); roll = D(np.arctan2(dot(np.cross(z, f), d), dot(z, f)))[:, 0] * e; put('hip roll', np.where(bend > 25, roll, np.nan))
        sh, th = frame(np.cross(unit(K - H), unit(F - K)), K - F), unit(p(s + 'ToeBase') - F); t = inv(sh, th); put('ankle*', D(np.arctan2(t[:, 1], np.hypot(t[:, 0], t[:, 2])))); put('foot turn on knee', np.where(bend > 25, -D(np.arctan2(t[:, 0], -t[:, 2] * -1)) * e, np.nan))
    return {k: np.concatenate(v) if isinstance(v, list) else v for k, v in o.items()}
def show(name, takes):
    A = {}
    for t in takes:
        try: r = read(t)
        except IndexError: print('no', t); continue
        for k, v in r.items(): A.setdefault(k, []).append(v)
    print(f'\n{name}: {len(takes)} takes\n{"":20s}    p0.1      p1     p50     p99   p99.9')
    for k, v in A.items(): v = np.concatenate(v); v = v[np.isfinite(v)]; print(f'{k:20s}' + ''.join(f'{x:8.0f}' for x in np.percentile(v, [.1, 1, 50, 99, 99.9])))
if __name__ == '__main__':
    if sys.argv[1:]: show(' '.join(sys.argv[1:]), sys.argv[1:])
    else: show('boxing', BOX); show('kicking (karate)', KICK)
