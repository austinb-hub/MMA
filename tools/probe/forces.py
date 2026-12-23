"""What the canvas would have to do. From where the mass of a body goes follows the force under its feet: weight comes from the ground and
from nowhere else. A man without skates and wings pushes sideways with no more than about his weight, never pulls himself down, and
the place where he pushes lies between his feet. Everything outside that is a body moved by an invisible hand, and looks light.
  python3 tools/probe/forces.py a.json ...     traces from trace.ts, against the CMU boxers (CMU_DATA), one yardstick for both"""
import sys, os, json
import numpy as np
from scipy.signal import butter, filtfilt
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.argv, keep = sys.argv[:1], sys.argv[1:]
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'style.py')).read().split('\nA = measure')[0]; exec(compile(src, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'style.py'), 'exec'))
PART = [('hips', 'chest', .142, .2), ('hips', 'neck', .355, .75), ('head', 'head', .081, 0), ('uarmL', 'farmL', .028, .44), ('uarmR', 'farmR', .028, .44), ('farmL', 'handL', .022, .6), ('farmR', 'handR', .022, .6), ('thighL', 'shinL', .1, .43), ('thighR', 'shinR', .1, .43), ('shinL', 'footL', .061, .5), ('shinR', 'footR', .061, .5)]
def com(d): return sum(w * (d[a] + (d[b] - d[a]) * u) for a, b, w, u in PART) / sum(p[2] for p in PART)
b, a = butter(2, 8 / 30)
def body(d):
    c = filtfilt(b, a, com(d), axis=0); v = np.gradient(c, axis=0) * 60; ac = np.gradient(v, axis=0) * 60; h = np.hypot(ac[:, 0], ac[:, 2]); up = 9.81 + ac[:, 1]; n = np.maximum(up, 1.5)
    cop = c[:, [0, 2]] - (c[:, 1] / n)[:, None] * ac[:, [0, 2]]; L, R = [(d['toe' + s] * .6 + d['foot' + s] * .4)[:, [0, 2]] for s in 'LR']; e = R - L; t = np.clip(((cop - L) * e).sum(1) / np.maximum(1e-6, (e * e).sum(1)), 0, 1); off = np.linalg.norm(cop - L - e * t[:, None], axis=1)
    r = np.hypot(np.gradient(v[:, 0]), np.gradient(v[:, 2]))
    return dict(v=np.hypot(v[:, 0], v[:, 2]), a=h, vy=np.abs(v[:, 1]), ay=ac[:, 1], mu=h / n, off=off, hip=np.linalg.norm(np.gradient(np.gradient(filtfilt(b, a, d['hips'], axis=0), axis=0), axis=0)[:, [0, 2]], axis=1) * 3600)
def table(name, S, pick=None):
    B = [body(d) for d in S]; q = {k: np.concatenate([x[k][6:-6] for x in B]) for k in B[0]}
    if pick is not None: q = {k: v[pick] for k, v in q.items()}
    p = lambda x: ' '.join(f'{y:6.2f}' for y in np.percentile(x, [50, 90, 99, 99.9]))
    print(f"{name:26s} n {len(q['v']):6d}  speed {p(q['v'])}  accel {p(q['a'])}  hips accel {p(q['hip'])}  friction asked {p(q['mu'])}  over 0.8: {100*np.mean(q['mu']>.8):5.2f}%  up-down accel p1/p99 {np.percentile(q['ay'],1):6.1f} {np.percentile(q['ay'],99):5.1f}  push outside the feet by over 15 cm {100*np.mean(q['off']>.15):5.1f}%")
print('m/s, m/s2; percentiles 50 90 99 99.9; everything low-passed at 8 Hz')
table('captured boxers', sum((captured(c) for c in ['13_17', '13_18', '14_01', '14_02', '14_03', '15_13', '17_10']), []))
for f in keep:
    D = json.load(open(f)); S = ours(f, 60); table(os.path.basename(f), S); hit = []
    for i in (0, 1):
        run = []
        for t in D['out'] + [[0]]:
            if t[0]: run.append((t[1 + i]['r'] < 30, t[1 + i]['k'] == 1))
            else:
                if len(run) > 60: hit += run[6:-6]
                run = []
    hit = np.array(hit); table('  just hit', S, hit[:, 0]); table('  striking, not hit', S, ~hit[:, 0] & hit[:, 1]); table('  neither', S, ~hit[:, 0] & ~hit[:, 1])
