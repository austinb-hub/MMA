"""Our fighters against captured boxers, with one yardstick. python3 tools/probe/style.py /tmp/cmp/a.json ...   (traces from trace.ts; captures from CMU_DATA)"""
import json, sys, os
import numpy as np
from scipy.signal import butter, filtfilt, find_peaks, welch
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../assets')); import bvh
CAP = dict(hips='Hips', chest='Spine1', neck='Neck1', head='Head', uarmL='LeftArm', farmL='LeftForeArm', handL='LeftHand', uarmR='RightArm', farmR='RightForeArm', handR='RightHand', thighL='LeftUpLeg', shinL='LeftLeg', footL='LeftFoot', toeL='LeftToeBase', thighR='RightUpLeg', shinR='RightLeg', footR='RightFoot', toeR='RightToeBase')
def captured(c):
    n, P, _ = bvh.load(c); ix = {k: i for i, k in enumerate(n)}; from scipy.signal import medfilt
    b, a = butter(2, 14 / 30); d = {k: filtfilt(b, a, medfilt(P[:, ix[v]], (5, 1)), axis=0) for k, v in CAP.items()}
    m = np.array([np.linalg.norm(d['handR'] - d['farmR'], axis=1).mean() + np.linalg.norm(d['farmR'] - d['uarmR'], axis=1).mean()]); return [d]
def ours(f, least=150):
    D = json.load(open(f)); J = D['J']; O = D['out']; res = []
    for i in (0, 1):
        run = []; 
        for t in O + [[0]]:
            if t[0]: run.append(t[1 + i]['p'])
            else:
                if len(run) > least: a = np.array(run).reshape(len(run), len(J), 3); res.append({k: a[:, q] for q, k in enumerate(J)})
                run = []
    return res
def pct(x, *q): return ' '.join(f'{v:7.2f}' for v in np.percentile(x, q)) if len(x) else '   none'
def measure(segs):
    M = {}
    def put(k, v): M.setdefault(k, []).extend(np.atleast_1d(v).tolist())
    for d in segs:
        k = (np.linalg.norm(d['thighL'] - d['shinL'], axis=1) + np.linalg.norm(d['shinL'] - d['footL'], axis=1)).mean() / .82  # everything as for a man of the same leg
        ac = d['uarmL'] - d['uarmR']; L = ac * [1, 0, 1]; L /= np.linalg.norm(L, axis=1, keepdims=True); mid = (d['uarmL'] + d['uarmR']) / 2; T = len(mid)
        ext, sp, rel = {}, {}, {}
        for s in 'LR':
            A = (np.linalg.norm(d['hand' + s] - d['farm' + s], axis=1) + np.linalg.norm(d['farm' + s] - d['uarm' + s], axis=1)).mean(); r = (d['hand' + s] - mid) / k; rel[s] = r; ext[s] = np.linalg.norm(d['hand' + s] - d['uarm' + s], axis=1) / A; sp[s] = np.linalg.norm(np.gradient(r, axis=0), axis=1) * 60
        ev = []
        for s in 'LR':
            pk, _ = find_peaks(ext[s], height=.80, prominence=.2, distance=14); ev += [(p, s) for p in pk if sp[s][max(0, p - 14):p + 1].max() > 3]
        busy = np.zeros(T, bool)
        for p, s in ev: busy[max(0, p - 24):p + 30] = True
        for p, s in ev:
            if p < 30 or p > T - 45: continue
            e = ext[s]; lo = e[p - 24:p + 1].min(); a = p - next((j for j in range(1, 30) if e[p - j] < lo + .15 * (e[p] - lo)), 30); lo2 = e[p:p + 40].min(); z = p + next((j for j in range(1, 44) if e[p + j] < lo2 + .15 * (e[p] - lo2)), 44)
            put('punch: out, s', (p - a) / 60); put('punch: back, s', (z - p) / 60); put('punch: top hand speed m/s', sp[s][a:p + 1].max()); w = rel[s][a:p + 1]; put('punch: path / straight line', np.linalg.norm(np.diff(w, axis=0), axis=1).sum() / max(.05, np.linalg.norm(w[-1] - w[0]))); w = rel[s][p:z + 1]; put('return: path / straight line', np.linalg.norm(np.diff(w, axis=0), axis=1).sum() / max(.05, np.linalg.norm(w[-1] - w[0])))
            put('punch: top elbow height over shoulder cm', 100 * ((d['farm' + s] - d['uarm' + s])[a:z + 1, 1]).max() / k)
            o = 'R' if s == 'L' else 'L'; hh = (d['hand' + o] - d['head'])[a:z + 1] / k; put('other hand: strays from face, cm', 100 * np.linalg.norm(hh - hh[0], axis=1).max()); put('other elbow: strays, cm', 100 * np.linalg.norm(((d['farm' + o] - mid)[a:z + 1] - (d['farm' + o] - mid)[a]) / k, axis=1).max())
        q = ~busy
        b, a_ = butter(2, 3 / 30, 'high')
        for s in 'LR':
            if q.sum() < 60: continue
            hp = filtfilt(b, a_, rel[s], axis=0); el = (d['farm' + s] - mid) / k; he = filtfilt(b, a_, el, axis=0)
            put('quiet hand speed m/s', sp[s][q]); put('quiet hand shake over 3 Hz, mm', 1000 * np.linalg.norm(hp, axis=1)[q]); put('quiet elbow shake over 3 Hz, mm', 1000 * np.linalg.norm(he, axis=1)[q]); acc = np.linalg.norm(np.gradient(np.gradient(rel[s], axis=0), axis=0), axis=1) * 3600; put('quiet hand acceleration m/s2', acc[q]); put('all hand acceleration m/s2', acc)
            out = ((d['farm' + s] - mid) * L).sum(1) * (1 if s == 'L' else -1) / k; put('quiet elbow out from middle cm', 100 * out[q]); put('quiet hand below eyes cm', 100 * ((d['head'] - d['hand' + s])[q, 1]) / k); put('quiet hand to hand cm', 100 * np.linalg.norm(d['handL'] - d['handR'], axis=1)[q] / k)
        ft = {s: d['toe' + s] / k for s in 'LR'}; fs = {s: np.linalg.norm(np.gradient(ft[s], axis=0), axis=1) * 60 for s in 'LR'}; h0 = {s: np.percentile(ft[s][:, 1], 10) for s in 'LR'}
        for s in 'LR':
            mv = fs[s] > .35; i = 0
            while i < T:
                if not mv[i]: i += 1; continue
                j = i
                while j < T and mv[j]: j += 1
                l = np.linalg.norm((ft[s][min(j, T - 1)] - ft[s][i]) * [1, 0, 1]); hi = (ft[s][i:j, 1] - h0[s]).max()
                if j - i >= 4 and hi < .3 and l > .03: put('step: length cm', 100 * l); put('step: time s', (j - i) / 60); put('step: top speed m/s', fs[s][i:j].max()); put('step: lift cm', 100 * hi)
                i = j
        put('feet both still, %', 100 * np.mean((fs['L'] < .35) & (fs['R'] < .35)))
        w = np.linalg.norm((ft['L'] - ft['R']) * [1, 0, 1], axis=1); put('stance cm', 100 * w)
        hp = filtfilt(b, a_, d['hips'] / k, axis=0); put('hips shake over 3 Hz, mm', 1000 * np.linalg.norm(hp, axis=1)); put('hips speed m/s', np.linalg.norm(np.gradient(d['hips'] / k, axis=0) * [1, 0, 1], axis=1) * 60)
        he = (d['head'] - d['hips']) / k; hh = filtfilt(b, a_, he, axis=0); put('head shake over 3 Hz, mm', 1000 * np.linalg.norm(hh, axis=1)); put('hips height / leg', d['hips'][:, 1] / k / .82)
        for s in 'LR':
            u = d['thigh' + s] - d['shin' + s]; v = d['foot' + s] - d['shin' + s]; c = (u * v).sum(1) / np.linalg.norm(u, axis=1) / np.linalg.norm(v, axis=1); kn = 180 - np.degrees(np.arccos(np.clip(c, -1, 1))); put('knee bend deg', kn); put('knee turning deg/s', np.abs(np.gradient(kn)) * 60)
            kk = (d['shin' + s] - d['hips']) / k; hk = filtfilt(b, a_, kk, axis=0); put('knee shake over 3 Hz, mm', 1000 * np.linalg.norm(hk, axis=1))
    return M
A = measure(sum((captured(c) for c in ['13_17', '13_18', '14_01', '14_02', '14_03', '15_13', '17_10']), [])); B = measure(sum((ours(f) for f in sys.argv[1:]), []))
print(f"{'':44s}{'captured boxers: n   p10  p50  p90  p99':>42s}   | ours")
for k in A: print(f'{k:42s}{len(A[k]):6d} {pct(A[k], 10, 50, 90, 99)}   | {len(B.get(k, [])):6d} {pct(B.get(k, []), 10, 50, 90, 99)}')
