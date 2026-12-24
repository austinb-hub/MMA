"""Muscle bellies as height on the skin. The mesh carries a man's bulk but only a point every centimetre or two; what makes a trained
body readable under a lamp is where one belly ends and the next begins. Each muscle here is a line from origin to insertion laid on
the skin of the man himself, with a width and a height along it. Where two meet, the crease between them comes by itself.
Written from general anatomy, in the frame of his own joints, so the same table fits every build."""
import numpy as np

def lay(b, tri, p, d, near=None):
    """Where a ray from inside the body leaves the skin."""
    A, B, C = (b[tri[:, i]] for i in range(3)); e1, e2 = B - A, C - A; h = np.cross(np.broadcast_to(d, e2.shape), e2); a = (e1 * h).sum(1); ok = np.abs(a) > 1e-14; f = np.where(ok, 1 / np.where(ok, a, 1), 0); s = p - A; u = f * (s * h).sum(1); q = np.cross(s, e1); v = f * (q @ d); t = f * (e2 * q).sum(1)
    hit = ok & (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6) & (t > .004); t = np.where(hit, t, 9.); k = t.min(); return p + d * k if k < 1 else p + d * (near or .05)
unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)

def table(J, hi):
    """name, group (T trunk, A arm, F forearm, L thigh, S shin), points (place, direction) left side, widths along it in metres on a man of 1.80, height in millimetres."""
    k = hi[1] / 1.8; hy, sy = J['hips'][1], J['uarmL'][1]; L = sy - hy; sx = J['uarmL'][0]; zc = .02
    def T(t, deg, x=0.):  # round the trunk: t 0 hip joint .. 1 shoulder joint, deg 0 front, 90 his left, 180 back
        a = np.radians(deg); return np.array([x * sx, hy + t * L, zc]), np.array([np.sin(a), 0, np.cos(a)])
    m = []; add = lambda name, g, pts, w, h: m.append((name, g, pts, np.array(w) * k, h * 1e-3))
    # ---- front
    for i, (t0, t1) in enumerate(((.605, .490), (.478, .358), (.346, .222))): add(f'abs{i}', 'T', [T(t0, 0, .205 - .01 * i), T(t1, 0, .20 - .015 * i)], [.041, .040], 4.6 - .4 * i)
    add('abs3', 'T', [T(.205, 0, .15), T(.03, 0, .09)], [.034, .022], 2.6)
    for i, (y, q) in enumerate(((.955, .56), (.89, .64), (.825, .70), (.765, .70), (.715, .62))): add(f'pec{i}', 'T', [T(y, 0, .10), T(y + (.86 - y) * .25, 14, .26), T(y + (.88 - y) * .62, 27, q)], [.030, .040, .036], (3.8, 4.4, 5.0, 5.6, 5.4)[i])
    for i in range(4): y = .665 - i * .080; add(f'serr{i}', 'T', [T(y + .055, 94 - i * 3), T(y - .012, 65 - i * 5)], [.027, .011], 3.8)
    for i in range(3): y = .46 - i * .105; add(f'obl{i}', 'T', [T(y + .07, 88), T(y - .035, 47 - i * 3)], [.042, .023], 2.6)
    add('obl', 'T', [T(.235, 122), T(.165, 85), T(.14, 50)], [.034, .042, .022], 4.6)  # the roll above the belt
    add('clav', 'T', [T(.985, 0, .10), T(1.01, 12, .42), (np.array([.80 * sx, sy - .01, zc - .02]), unit([0, .45, 1]))], [.013, .012, .012], 4.2); add('scm', 'T', [(np.array([.030 * k, J['head'][1] + .010 * k, J['head'][2] - .012]), unit([1, 0, -.25])), (np.array([.010 * k, J['neck'][1] + .010 * k, J['neck'][2]]), unit([.85, 0, 1])), T(.995, 0, .08)], [.018, .017, .009], 4.4)
    # ---- back
    add('erector', 'T', [T(.02, 180, .15), T(.25, 180, .17), T(.48, 180, .17), T(.66, 180, .15)], [.030, .036, .032, .015], 5.2)
    for i, (y, a0, a1) in enumerate(((.16, 160, 128), (.31, 160, 116), (.46, 158, 106), (.60, 154, 103))): add(f'lat{i}', 'T', [T(y, a0), T(y + .17, (a0 + a1) / 2), T(min(.80, y + .33), a1)], [.030, .050, .040], 4.0)
    add('trapLow', 'T', [T(.52, 180, .05), T(.72, 180, .16), T(.88, 180, .38)], [.014, .036, .024], 4.4); add('trapMid', 'T', [T(.90, 180, .10), T(.93, 180, .32), T(.965, 172, .56)], [.040, .034, .020], 4.4)
    add('trapUp', 'T', [T(1.20, 165, .08), T(1.085, 155, .30), T(1.035, 155, .62)], [.034, .038, .024], 4.6)
    add('rhomb', 'T', [T(.80, 180, .12), T(.70, 178, .34)], [.024, .020], 3.0); add('infra', 'T', [T(.74, 172, .42), T(.80, 168, .56), T(.90, 165, .78)], [.028, .042, .026], 5.4); add('teres', 'T', [T(.655, 164, .46), T(.74, 158, .64), T(.83, 155, .80)], [.022, .030, .022], 4.6)
    # ---- arm: f where it folds, o its outer side
    s, e, h = J['uarmL'], J['farmL'], J['handL']; ax, fx = unit(e - s), unit(h - e); f = unit(fx - (fx @ ax) * ax); o = np.cross(ax, f); o = o if o[1] > 0 else -o
    def A(t, deg): a = np.radians(deg); return s + (e - s) * t, f * np.cos(a) + o * np.sin(a)  # deg 0 front, 90 outside, 180 back
    clav, spine = np.array([s[0] * .70, s[1] - .01, s[2]]), np.array([s[0] * .72, s[1] - .005, s[2]])
    add('deltF', 'A', [(clav, unit([0, .30, 1])), (s + ax * .015, unit(f * .9 + o * .45)), A(.42, 58)], [.024, .038, .013], 5.6); add('deltM', 'A', [(s - np.array([.012, 0, 0]), unit([.1, 1, 0])), A(.16, 92), A(.47, 82)], [.026, .040, .012], 6.2); add('deltB', 'A', [(spine, unit([0, .35, -1])), A(.10, 148), A(.44, 104)], [.024, .038, .013], 5.6)
    add('biceps1', 'A', [A(.22, 8), A(.62, 14), A(.93, 4)], [.015, .031, .010], 6.6); add('biceps2', 'A', [A(.22, -18), A(.60, -34), A(.92, -14)], [.014, .027, .009], 5.6); add('brach', 'A', [A(.52, 62), A(.74, 52), A(.97, 38)], [.012, .022, .015], 4.6)
    add('triLat', 'A', [A(.18, 135), A(.44, 128), A(.70, 146)], [.018, .034, .013], 6.8); add('triLong', 'A', [A(.16, 196), A(.46, 204), A(.74, 186)], [.020, .036, .014], 6.8); add('triMed', 'A', [A(.70, 232), A(.92, 214)], [.013, .010], 3.0)
    # ---- forearm
    oo = unit(o - (o @ fx) * fx); ff = np.cross(fx, oo); ff = ff if ff @ (-ax) > 0 else -ff
    def F(t, deg): a = np.radians(deg); return e + (h - e) * t, ff * np.cos(a) + oo * np.sin(a)
    add('brr', 'F', [A(.86, 66), F(.16, 58), F(.45, 48), F(.80, 40)], [.016, .027, .019, .007], 5.4); add('ext', 'F', [F(.02, 105), F(.28, 112), F(.60, 100), F(.92, 95)], [.015, .027, .016, .006], 5.0); add('ecu', 'F', [F(.06, 150), F(.34, 152), F(.75, 145)], [.017, .028, .012], 4.8); add('flex1', 'F', [F(.03, -60), F(.26, -38), F(.60, -18), F(.93, -6)], [.018, .028, .016, .006], 5.2); add('flex2', 'F', [F(.05, -112), F(.32, -98), F(.72, -80)], [.017, .028, .012], 4.8)
    # ---- leg
    g, q, a = J['thighL'], J['shinL'], J['footL']
    def H(t, deg): r = np.radians(deg); return g + (q - g) * t, np.array([np.sin(r), 0, np.cos(r)])
    add('recF', 'L', [H(.14, 14), H(.48, 8), H(.80, 2)], [.026, .045, .018], 6.0); add('vasL', 'L', [H(.16, 62), H(.52, 52), H(.88, 38)], [.040, .054, .022], 7.0); add('vasM', 'L', [H(.50, -42), H(.76, -40), H(.95, -30)], [.016, .041, .021], 8.0); add('add', 'L', [H(.10, -52), H(.42, -74), H(.70, -92)], [.042, .046, .020], 4.0); add('hamL', 'L', [H(.20, 158), H(.55, 148), H(.97, 128)], [.034, .046, .014], 6.0); add('hamM', 'L', [H(.20, 196), H(.55, 206), H(.97, 226)], [.034, .046, .014], 6.0)
    def Z(t, deg): r = np.radians(deg); return q + (a - q) * t, np.array([np.sin(r), 0, np.cos(r)])
    add('gasM', 'S', [Z(.03, 205), Z(.24, 212), Z(.47, 204)], [.021, .043, .022], 7.4); add('gasL', 'S', [Z(.03, 158), Z(.22, 146), Z(.42, 150)], [.020, .039, .019], 7.0); add('sol', 'S', [Z(.36, 118), Z(.56, 126), Z(.78, 150)], [.016, .023, .010], 3.8); add('solM', 'S', [Z(.38, 242), Z(.58, 232), Z(.78, 210)], [.016, .023, .010], 3.8); add('tib', 'S', [Z(.10, 34), Z(.34, 28), Z(.72, 6)], [.019, .026, .009], 5.0); add('per', 'S', [Z(.10, 74), Z(.40, 76), Z(.75, 98)], [.015, .019, .008], 3.8); add('ach', 'S', [Z(.62, 180), Z(.95, 180)], [.011, .008], 3.0)
    add('patella', 'S', [(q + np.array([0, .028 * k, 0]), np.array([0, 0, 1.])), (q + np.array([0, .004 * k, 0]), np.array([0, 0, 1.]))], [.022, .019], 4.5); add('patTen', 'S', [(q + np.array([0, -.015 * k, 0]), np.array([0, 0, 1.])), Z(.11, 6)], [.010, .008], 2.5)
    return m

def bellies(P, N, J, b, tri, hi, w):
    """Height at the points P (normals N) of the skin b, metres, for a lean and muscular man. `w(*bones)`: how far a point belongs to these bones."""
    side = {}; H = np.zeros(len(P), np.float32); S0 = np.zeros(len(P), np.float32)
    for sg, s in ((1, 'L'), (-1, 'R')):
        flip = np.array([sg, 1, 1.]); Js = {n: np.array(J[n[:-1] + s] if n.endswith('L') and n[:-1] + 'R' in J else J[n]) * flip for n in J}; bm = b * flip
        G = dict(T=w('hips', 'spine1', 'spine2', 'spine3', 'chest', 'upper', 'neck', 'clav' + s, 'delt' + s, 'glute' + s) + .6 * w('uarm' + s), A=w('uarm' + s, 'uarmT' + s, 'delt' + s, 'clav' + s, 'upper', 'farm' + s), F=w('farm' + s, 'farmT' + s, 'uarmT' + s, 'hand' + s), L=w('thigh' + s, 'glute' + s, 'shin' + s, 'hips'), S=w('shin' + s, 'thigh' + s, 'foot' + s))
        for name, g, pts, wd, top in table(Js, hi):
            C = np.array([lay(bm, tri, np.asarray(p, float), unit(d)) for p, d in pts]) * flip; m = wd.max() * 1.05; near = np.nonzero((G[g] > .3) & np.all((P > C.min(0) - m) & (P < C.max(0) + m), 1))[0]
            if not len(near): continue
            if name in ('abs0', 'abs1', 'abs2'): C = C + np.array([0, sg * (.004 if name != 'abs1' else -.003), 0])  # hardly anybody's rows line up
            if g == 'T' and name[:3] in ('abs', 'ere', 'pec', 'tra', 'rho', 'cla'): near = near[P[near, 0] * sg > -.004]
            Q, best, wid = P[near], np.full(len(near), 9.), np.full(len(near), 1.); D = np.array([unit(d) for _, d in pts]) * flip; ok = np.zeros(len(near)); n = len(C) - 1
            # a smooth line through the points, in short pieces
            T = np.linspace(0, n, n * 6 + 1); Cs = np.stack([np.interp(T, range(n + 1), C[:, c]) for c in range(3)], 1); Cs[1:-1] = (Cs[:-2] + 2 * Cs[1:-1] + Cs[2:]) / 4; Ws = np.interp(T, range(n + 1), wd); Ds = np.stack([np.interp(T, range(n + 1), D[:, c]) for c in range(3)], 1)
            for i in range(len(Cs) - 1):
                d = Cs[i + 1] - Cs[i]; t = np.clip(((Q - Cs[i]) @ d) / (d @ d + 1e-12), 0, 1); r = np.linalg.norm(Q - Cs[i] - t[:, None] * d, axis=1); ww = Ws[i] + (Ws[i + 1] - Ws[i]) * t; u = r / ww; k = u < best; best = np.where(k, u, best); wid = np.where(k, ww, wid); ok = np.where(k, N[near] @ unit(Ds[i]), ok)
            if name[:3] == 'abs': # a slab with rounded corners, not a sausage
                c, d = (C[0] + C[1]) / 2, C[1] - C[0]; l = np.linalg.norm(d); a_ = (Q - c) @ d / l; r = np.linalg.norm(Q - c - a_[:, None] * d / l, axis=1); best = ((np.abs(a_) / (l / 2)) ** 3 + (r / (wd[0] + (wd[1] - wd[0]) * np.clip(a_ / l + .5, 0, 1))) ** 3) ** (1 / 3); wid = np.full(len(near), wd.max())
            v = top * (wid / wd.max()) ** .5 * np.clip(1 - best ** 2, 0, 1) ** .7 * np.clip((ok + .1) / .35, 0, 1) * np.clip(G[g][near] / .7, 0, 1)
            # the larger of the two, a little rounded where they meet
            H[near] = np.maximum(H[near], v)
    return H
