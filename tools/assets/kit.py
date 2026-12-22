"""Stage 4: what they wear, built on each man's own skin so it deforms with him: MMA gloves with open fingers, three cuts of shorts,
knee sleeves, ankle supports, mouthguard, eyes, hair and beard shells; the referee's uniform.
usage: python3 tools/assets/kit.py -> public/assets/kit/<id>.bin + kit.json + <id>_k.webp"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh
from skins import BONES, EAR, ID, META, NB, QUADS, ROOT, W, beard_region, hexc, landmarks, roster, scalp, sm
OUT = f'{ROOT}/public/assets/kit'
_, _, F = mh.base(); ALLW = np.load('/tmp/cagework_shared.npz')['W']
fingers = lambda s, j=None: [b for b in BONES if b[0] == 'f' and b[1].isdigit() and b.endswith(s) and (j is None or b[2] == str(j))]
wsum = lambda ns: W[:, [ID[n] for n in ns]].sum(1)

class Kit:
    """Accumulates parts. Per vertex: position, atlas uv, material (roughness, cloth sheen), four bones."""
    def __init__(s): s.v, s.uv, s.m, s.w, s.t, s.n = [], [], [], [], [], 0
    def add(s, v, tris, w, uv, rough, sheen):
        n = len(v); s.v.append(v); s.uv.append(np.broadcast_to(uv, (n, 2)).copy()); s.m.append(np.broadcast_to([rough, sheen], (n, 2)).copy()); s.w.append(w); s.t.append(np.asarray(tris).reshape(-1, 3) + s.n); s.n += n
def smooth_vals(a, quads, n, it):
    e = np.concatenate([quads[:, [i, (i + 1) % 4]] for i in range(4)]); e = np.concatenate([e, e[:, ::-1]]); c = np.bincount(e[:, 0], minlength=n)
    for _ in range(it): s = np.zeros_like(a); np.add.at(s, e[:, 0], a[e[:, 1]]); a = .5 * a + .5 * s / np.maximum(c, 1).reshape((-1,) + (1,) * (a.ndim - 1))
    return a

def unwrap(kit):
    """Faces of the last part that straddle the texture cut get their own copies of the vertices on the far side."""
    v, uv, m, w, t = kit.v[-1], kit.uv[-1], kit.m[-1], kit.w[-1], kit.t[-1]; o = kit.n - len(v); t = t - o; x = uv[t, 0]; bad = np.ptp(x, axis=1) > .3; low = bad[:, None] & (x < .3); ids, inv = np.unique(t[low], return_inverse=True); t = t.copy(); t[low] = len(v) + inv
    nu = uv[ids].copy(); nu[:, 0] += .625; kit.v[-1] = np.concatenate([v, v[ids]]); kit.uv[-1] = np.concatenate([uv, nu]); kit.m[-1] = np.concatenate([m, m[ids]]); kit.w[-1] = np.concatenate([w, w[ids]]); kit.t[-1] = t + o; kit.n += len(ids)

def shell(kit, b, n, mask, offset, uvf, rough, sheen, it=2, rim=.0025, cuts=()):
    """Cut the faces whose corners are all in `mask`, push them out by `offset`, close the edge with a turned-in rim.
    With `cuts` (heights), faces that straddle a cut are trimmed to it, so hems are straight whatever the mesh does."""
    q = QUADS[mask[QUADS].any(1) if cuts else mask[QUADS].all(1)]; b, n, WW = b.copy(), n.copy(), W
    if cuts:
        WW = W.copy(); inside = {}
        for f in q:
            for i in range(4):
                for k in ((i + 1) % 4, (i + 3) % 4):
                    if not mask[f[i]] and mask[f[k]]: inside.setdefault(f[i], []).append(f[k])
        q = q[[all(mask[x] or x in inside for x in f) for f in q]]; b0 = b.copy()
        for o, ins in inside.items():
            P, Wt = [], []
            for i in ins:
                c = min(cuts, key=lambda h: abs(h - (b0[o, 1] + b0[i, 1]) / 2)); d = b0[o, 1] - b0[i, 1]; t = np.clip((c - b0[i, 1]) / d, 0, 1) if abs(d) > 1e-6 else 0; P.append(b0[i] + (b0[o] - b0[i]) * t); Wt.append(W[i] * (1 - t) + W[o] * t)
            b[o] = np.mean(P, 0); WW[o] = np.mean(Wt, 0)
    used, inv = np.unique(q, return_inverse=True); q = inv.reshape(-1, 4); off = smooth_vals(offset[used], q, len(used), it); sm_ = 0 if cuts else .35; p = smooth_vals(b[used], q, len(used), 1) * sm_ + b[used] * (1 - sm_) + n[used] * off[:, None]
    e = np.concatenate([q[:, [i, (i + 1) % 4]] for i in range(4)]); key = {}
    for a, c in e: key[(a, c)] = key.get((a, c), 0) + 1
    edge = [(a, c) for a, c in key if (c, a) not in key]; rimv = sorted({x for x, _ in edge} | {y for _, y in edge}); ri = {x: len(used) + i for i, x in enumerate(rimv)}
    pr = b[used][rimv] + n[used][rimv] * -rim if rimv else np.zeros((0, 3)); v = np.concatenate([p, pr]); w = np.concatenate([WW[used], WW[used][rimv]]) if rimv else WW[used]
    t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]).tolist()
    for a, c in edge: t += [[c, a, ri[a]], [c, ri[a], ri[c]]]
    uv = uvf(b[used], n[used]); uv = np.concatenate([uv, uv[rimv]]) if rimv else uv; kit.add(v, t, w, uv, rough, sheen); return used

# atlas: 1024x512. left 640: shorts wrapped once round (front centre at x=160, back at x=480); right: glove, plain swatches
def swatch(i): return np.array([[(672 + (i % 5) * 64 + 24) / 1024, (400 + (i // 5) * 56 + 20) / 512]])
def glove(kit, B, J, b, n, s):
    o = np.array(B['anchors']['hand' + s][1:]); o /= np.linalg.norm(o); wr = J['hand' + s]; kn = (J['f31' + s] + J['f41' + s]) / 2; ax = (kn - wr) / np.linalg.norm(kn - wr); L = np.linalg.norm(kn - wr); u = (b - wr) @ ax; o = o - (o @ ax) * ax; o /= np.linalg.norm(o); side = np.cross(ax, o)
    hand = wsum(['hand' + s, 'farmT' + s, 'farm' + s] + fingers(s)) > .97; m = hand & (u > -.052); lim = np.zeros(NB, bool)
    for f in range(1, 6):
        j1, j2 = J[f'f{f}1{s}'], J[f'f{f}2{s}']; d = (j2 - j1) / np.linalg.norm(j2 - j1); t = (b - j1) @ d; own = wsum([f'f{f}{k}{s}' for k in (1, 2, 3)]) > .5; lim |= own & (t > (.024 if f > 1 else np.linalg.norm(j2 - j1) + .008))
    m &= ~lim; back = np.clip(-(n @ o), 0, 1); x = (b - kn) @ side
    pad = sm(.028, .05, u) * sm(L + .034, L + .016, u) * back ** .6 * sm(.062, .048, np.abs(x + 0)); strap = sm(-.052, -.046, u) * sm(.004, -.004, u); thumb = wsum([f'f1{k}{s}' for k in (1, 2, 3)])
    off = .0032 + .0165 * pad * (1 - .8 * thumb) + .0035 * strap + .004 * thumb * back
    def uv(p, nn): q = p - wr; a = q @ ax; c = q @ side; bk = (nn @ o) < .1; return np.stack([np.where(bk, (832 + c * 1500), 832 + 60 + c * 200) / 1024, np.where(bk, 40 + (a + .06) * 1500, 300 + a * 100) / 512], 1)
    return shell(kit, b, n, m, off, uv, .55, 0, it=2, rim=.001), m & (u > -.03) & (u < L - .005)

def shorts(kit, B, J, b, n, cut):
    """Returns the mask of skin that can be dropped because cloth always covers it."""
    k = B['hi'][1] / 1.8; T = ['hips', 'spine1', 'spine2', 'spine3', 'gluteL', 'gluteR', 'thighL', 'thighR']; tor = wsum(T) > .6; crotch = b[tor & (np.abs(b[:, 0]) < .012) & (b[:, 1] < J['hips'][1])][:, 1].min(); waist = J['spine1'][1] + (.055 if cut == 'muayThai' else .04) * k
    uvt = lambda th, y: np.stack([((th + np.pi / 2) % (2 * np.pi)) / (2 * np.pi) * 640 / 1024, (30 + (waist - y) / (.62 * k) * 440) / 512], 1)  # cut down the right side seam
    if cut == 'vale':
        hem = J['thighL'][1] - .175 * k; m = tor & (b[:, 1] < waist) & (b[:, 1] > hem); th = np.arctan2(b[:, 0], b[:, 2] - J['hips'][2] - .02)
        off = np.full(NB, .0024); bulge = np.exp(-((b[:, 0] / .045) ** 2 + ((b[:, 1] - crotch - .055) / .05) ** 2)) * np.clip(n[:, 2], 0, 1); off = off + .014 * bulge
        shell(kit, b, n, m, off, lambda p, nn: uvt(np.arctan2(p[:, 0], p[:, 2] - J['hips'][2] - .02), p[:, 1]), (.62), .35, it=3, cuts=(waist, hem)); unwrap(kit); return tor & (b[:, 1] < waist - .012) & (b[:, 1] > hem + .014)
    M, HALF, IN = 48, 25, 7; ease_w = .004; ph = np.arange(M) / M * 2 * np.pi  # 0 = front centre, increasing toward +X
    def profile(pts, c, e1, e2, ang, ease, q=.97):
        d = pts - c; a = np.arctan2(d @ e2, d @ e1); r = np.hypot(d @ e1, d @ e2); out = np.zeros(len(ang))
        for i, t in enumerate(ang): w = np.abs((a - t + np.pi) % (2 * np.pi) - np.pi) < .16; out[i] = np.quantile(r[w], q) if w.sum() > 1 else np.nan
        i = np.arange(len(ang)); g = ~np.isnan(out); out = np.interp(i, np.concatenate([i[g] - len(ang), i[g], i[g] + len(ang)]), np.tile(out[g], 3))
        for _ in range(2): out = .25 * np.roll(out, 1) + .5 * out + .25 * np.roll(out, -1)
        return out + ease
    rows, V, th = [], [], []; ys = np.linspace(waist, crotch + .012, 9)
    for r, y in enumerate(ys):
        s = tor & (np.abs(b[:, 1] - y) < .02 * k); c = np.array([0, y, b[s][:, 2].mean()]); rad = profile(b[s], c, np.array([0, 0, 1.]), np.array([1., 0, 0]), ph, ease_w + .010 * k * sm(0, 6, r)); rows.append(range(len(V), len(V) + M))
        for t, q in zip(ph, rad): V.append(c + q * np.array([np.sin(t), 0, np.cos(t)])); th.append(t if t <= np.pi else t - 2 * np.pi)
    seam = []; f0, bk = V[rows[-1][0]], V[rows[-1][24]]
    for i in range(1, IN + 1): t = i / (IN + 1); p = bk * (1 - t) + f0 * t; p = p.copy(); p[1] = crotch - .012 * k - .006 * np.sin(np.pi * t); p[0] = 0; seam.append(len(V)); V.append(p); th.append(np.pi * (1 - t) * .999)
    T3 = []; quad = lambda a, c, d, e: T3.extend([[a, d, c], [c, d, e]])
    for r in range(len(rows) - 1):
        for j in range(M): quad(rows[r][j], rows[r][(j + 1) % M], rows[r + 1][j], rows[r + 1][(j + 1) % M])
    LEN = {'board': .74, 'muayThai': .43}[cut]; flare = {'board': (.012, .026), 'muayThai': (.016, .05)}[cut]; NR = 11 if cut == 'board' else 8; dropm = tor & (b[:, 1] < waist - .015) & (b[:, 1] > crotch)
    for s, e in (('L', 1), ('R', -1)):
        ring = [rows[-1][j] if e > 0 else rows[-1][(M - j) % M] for j in range(HALF)] + seam; hp, kn = J['thigh' + s], J['shin' + s]; ax = (kn - hp) / np.linalg.norm(kn - hp); L = np.linalg.norm(kn - hp); e1 = np.array([0, 0, 1.]); e1 -= (e1 @ ax) * ax; e1 /= np.linalg.norm(e1); e2 = np.array([e, 0, 0.]); e2 -= (e2 @ ax) * ax; e2 /= np.linalg.norm(e2)
        P0 = np.array([V[i] for i in ring]); s0 = np.maximum((P0 - hp) @ ax, 0); d0 = P0 - hp - s0[:, None] * ax; cen = np.zeros(3); a0 = np.unwrap(np.arctan2((d0 - cen) @ e2, (d0 - cen) @ e1)); a0 = np.arctan2(d0 @ e2, d0 @ e1); a1 = np.concatenate([np.linspace(0, np.pi, HALF), np.pi + np.arange(1, IN + 1) / (IN + 1) * np.pi]); a0 = np.where(a0 < -.35, a0 + 2 * np.pi, a0); prev = ring; leg = wsum(['thigh' + s, 'glute' + s, 'shin' + s]) > .45; own = b[:, 0] * e > .001
        for r in range(1, NR + 1):
            u = r / NR; st = s0 + (L * LEN - s0) * u; mid = float(np.median(st)); sl = leg & own & (np.abs((b - hp) @ ax - np.clip(mid, .06, None)) < .034 * k); rad = profile(b[sl], hp, e1, e2, a1, flare[0] * k + (flare[1] - flare[0]) * k * u ** 1.3); ang = a0 + (a1 - a0) * min(1, u * 2.2); rr = np.interp(ang % (2 * np.pi), np.append(a1, 2 * np.pi), np.append(rad, rad[0])); wave = 1 + (.05 if cut == 'muayThai' else .03) * np.sin(ang * 5 + e) * u ** 2; cur = []
            r0 = np.linalg.norm(d0, axis=1); rr = rr * wave * min(1, u * 1.8) + r0 * (1 - min(1, u * 1.8))
            for j in range(len(ring)):
                p = hp + ax * (st[j] - (.012 * k * u if cut == 'muayThai' and 9 < j < 15 else 0)) + rr[j] * (np.cos(ang[j]) * e1 + np.sin(ang[j]) * e2); p[0] = e * max(e * p[0], .004 + .004 * u); cur.append(len(V)); V.append(p); t_ = np.arctan2(p[0] - 0, p[2] - hp[2]) if j < HALF else th[ring[j]]; th.append(e * (j / (HALF - 1)) * np.pi if j < HALF else e * np.pi * (1 - (j - HALF + 1) / (IN + 1)))
            m = len(ring)
            for j in range(m):
                a, c, d, f = prev[j], prev[(j + 1) % m], cur[j], cur[(j + 1) % m]
                if e > 0: quad(a, c, d, f)
                else: quad(c, a, f, d)
            prev = cur
        # turned-up hem
        base = len(V)
        for j in prev: p = V[j]; c = hp + ax * ((p - hp) @ ax); V.append(c + (p - c) * .93 - ax * .012); th.append(th[j])
        for j in range(m):
            a, c, d, f = prev[j], prev[(j + 1) % m], base + j, base + (j + 1) % m
            if e > 0: quad(a, c, d, f)
            else: quad(c, a, f, d)
        dropm |= leg & own & ((b - hp) @ ax < L * LEN - .055 * k) & (b[:, 1] <= crotch + .02) & ((b - hp) @ ax > .0)
    V = np.array(V); th = np.array(th); T3 = np.array(T3); bi = np.nonzero(tor | (wsum(['shinL', 'shinR']) > .3))[0]; d, i = cKDTree(b[bi]).query(V, 8); ok = (np.sign(b[bi][i][:, :, 0]) == np.sign(V[:, None, 0])) | (np.abs(V[:, None, 0]) < .02) | (V[:, None, 1] > crotch); wt = 1 / (d + .008) ** 2 * (ok + 1e-3); w = (W[bi][i] * wt[..., None]).sum(1) / wt.sum(1)[:, None]
    e = np.concatenate([T3[:, [0, 1]], T3[:, [1, 2]], T3[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]]); cnt = np.bincount(e[:, 0], minlength=len(V))
    for _ in range(18): acc = np.zeros_like(w); np.add.at(acc, e[:, 0], w[e[:, 1]]); w = .5 * w + .5 * acc / cnt[:, None]
    for x in ('shinL', 'shinR'): w[:, ID['thigh' + x[-1]]] += w[:, ID[x]]; w[:, ID[x]] = 0
    n0 = len(V); uv = uvt(th, V[:, 1]); kit.add(V, T3, w, uv, .78, .8); unwrap(kit); return dropm

def band(kit, J, b, n, s, a, c, bones, off, sw, rough=.85, sheen=.6):
    ax = J[bones[1] + s] - J[bones[0] + s]; m = wsum([x + s for x in bones + ('foot', 'glute')]) > .9; t = b[:, 1]; m &= (t < a) & (t > c); shell(kit, b, n, m, np.full(NB, off), lambda p, nn: np.repeat(swatch(sw), len(p), 0), rough, sheen, it=1, cuts=(a, c))

def eyes(B):
    """Two eyeballs as one little mesh. uv: disc coordinates round the pupil, so the shader can draw iris and wet edge."""
    v, uv, t, side = [], [], [], []; N, R = 20, 9
    for k, s in enumerate('LR'):
        c, r = np.array(B['eye'][s]['c']), B['eye'][s]['r']; o = len(v); v.append(c + [0, 0, r * 1.06]); uv.append([0, 0]); side.append(k)
        for i in range(1, R + 1):
            a = i / R * 1.75; bulge = 1 + .06 * np.exp(-(a / .5) ** 4)
            for j in range(N): h = j / N * 2 * np.pi; v.append(c + r * bulge * np.array([np.sin(a) * np.cos(h), np.sin(a) * np.sin(h), np.cos(a)])); uv.append([a * np.cos(h), a * np.sin(h)]); side.append(k)
        for j in range(N): t.append([o, o + 1 + j, o + 1 + (j + 1) % N])
        for i in range(R - 1):
            for j in range(N): a, b_, c_, d = o + 1 + i * N + j, o + 1 + i * N + (j + 1) % N, o + 1 + (i + 1) * N + j, o + 1 + (i + 1) * N + (j + 1) % N; t += [[a, c_, b_], [b_, c_, d]]
    return np.array(v), np.array(uv), np.array(t), np.array(side)

HAIR = {  # shells: top length, side length (m), clump size, wave; the fragment shader turns these into strands
 'bald': None, 'buzz': dict(top=.006, side=.004, kind=0), 'short': dict(top=.030, side=.008, kind=1), 'curly': dict(top=.045, side=.030, kind=2), 'cornrows': dict(top=.009, side=.009, kind=3), 'topknot': dict(top=.011, side=.009, kind=4), 'mohawk': dict(top=.052, side=.0035, kind=1), 'long-tied': dict(top=.011, side=.009, kind=4)}
BEARD = {'none': 0, 'stubble': 0, 'goatee': .011, 'full': .013, 'moustache': .008}
_SH = np.load('/tmp/cagework_shared.npz'); RV_POS, RV_UV, RV_INV = _SH['pos_of'], _SH['uv'], _SH['inv']
def hair(L, B, J, b, n, A):
    """Scalp and beard patches with length per vertex. Drawn as shells."""
    hi = np.array(B['hi']); h = HAIR[L['hair']]; ln = np.zeros(NB); kind = np.zeros(NB); head = wsum(['head', 'neck', 'jaw']); noear = 1 - np.clip(EAR * 1.6, 0, 1)
    if h:
        sc, az, el = scalp(b, J, hi, L['hair']); den = sm(-.02, .12, sc) * head * noear; top = sm(.25, .75, el + .22 * (az > 2) * 0); ln = den * (h['side'] + (h['top'] - h['side']) * top); kind[:] = h['kind']
        if L['hair'] == 'mohawk': strip = sm(.036, .024, np.abs(b[:, 0])) * den * (el > -.3); ln = np.maximum(den * h['side'], strip * h['top'] * np.interp(az, [0, 1.5, 3.1], [.95, 1, .55]))
        if L['hair'] == 'short': ln *= np.interp(az, [0, .6, 1.4, 3.1], [1.0, .95, .8, .75])
    bl = BEARD[L['beard']]
    if bl:
        r = beard_region(b, J, hi, A)[L['beard']] * noear; q = r * bl * (1 + .55 * sm(A['jawY'] + .02, A['jawY'] - .004, b[:, 1])); sel = q > ln; kind[sel] = 5; ln = np.maximum(ln, q)
    keep = (ln[QUADS].max(1) > .0012); q = RV_INV[keep]; b, n, ln, kind, WR = b[RV_POS], n[RV_POS], ln[RV_POS], kind[RV_POS], W[RV_POS]
    if not len(q): return None
    used, inv = np.unique(q, return_inverse=True); q = inv.reshape(-1, 4); c = np.array([0, hi[1] - .098, J['head'][2] + .012]); d = b[used] - c; el = np.arccos(np.clip(d[:, 1] / np.linalg.norm(d, axis=1), -1, 1)); a = np.arctan2(d[:, 0], d[:, 2])
    beard = kind[used] == 5; uv = np.where(beard[:, None], np.stack([d[:, 0] * 1.0, d[:, 1]], 1), np.stack([el * np.sin(a), el * np.cos(a)], 1) * .1)  # metres-ish over the scalp, equidistant from the crown
    return dict(v=b[used], n=n[used], w=WR[used], uv=uv, uv2=RV_UV[used], len=ln[used], kind=kind[used], t=np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]))

def bun(kit, B, J):
    """Knot of tied hair at the crown: a squashed ball with twisted ridges, plus the tie."""
    hi = B['hi']; c = np.array([0, hi[1] - .006, J['head'][2] - .055]); v, t = [], []; N, R = 28, 14
    for i in range(R + 1):
        a = i / R * np.pi
        for j in range(N): h = j / N * 2 * np.pi; r = (1 + .07 * np.sin(h * 7 + a * 5)) * .031 * (np.sin(a) ** .8 * 1.0 + .02); p = np.array([r * np.cos(h), .024 * np.cos(a) * 1.15, r * np.sin(h)]); cs, sn = np.cos(-.7), np.sin(-.7); v.append(c + [p[0], p[1] * cs - p[2] * sn, p[1] * sn + p[2] * cs])
    for i in range(R):
        for j in range(N): a, b_, c_, d = i * N + j, i * N + (j + 1) % N, (i + 1) * N + j, (i + 1) * N + (j + 1) % N; t += [[a, b_, c_], [b_, d, c_]]
    w = np.zeros((len(v), len(BONES))); w[:, ID['head']] = 1; kit.add(np.array(v), t, w, swatch(4), .62, .3)

def atlas(sid, L):
    im = Image.new('RGB', (1024, 512), (24, 24, 26)); d = ImageDraw.Draw(im); font = lambda s: ImageFont.truetype('/usr/share/fonts/truetype/google-fonts/Poppins-Bold.ttf', s); rgb = lambda c, k=1.0: tuple(int(min(1, x * k) * 255) for x in c)
    S = L['shorts'] if L else dict(cut='ref', main='#15161a', trim='#2a2c31'); main, trim = hexc(S['main']), hexc(S['trim']); d.rectangle((0, 0, 640, 512), fill=rgb(main)); band_h = {'muayThai': 62, 'board': 40, 'vale': 30}.get(S['cut'], 0); d.rectangle((0, 0, 640, band_h), fill=rgb(trim))
    for cx in (0, 320, 640):  # side seams sit at a quarter turn from the front (x=160)
        if S['cut'] == 'board': d.polygon([(cx - 14, band_h), (cx + 14, band_h), (cx + 46, 512), (cx - 46, 512)], fill=rgb(trim)); d.line([(cx - 15, band_h), (cx - 47, 512)], fill=rgb(main, .6), width=3); d.line([(cx + 15, band_h), (cx + 47, 512)], fill=rgb(main, .6), width=3)
        if S['cut'] == 'muayThai': d.rectangle((cx - 16, band_h, cx + 16, 512), fill=rgb(trim)); d.rectangle((cx - 9, band_h, cx + 9, 512), fill=rgb(main, .72))
        if S['cut'] == 'vale': d.polygon([(cx - 30, band_h), (cx + 30, band_h), (cx + 12, 512), (cx - 12, 512)], fill=rgb(trim))
    for x in range(0, 640, 7): d.line([(x, 0), (x, band_h - 3)], fill=rgb(trim, .86), width=1)
    im.paste(im.crop((0, 0, 32, 512)), (640, 0))
    if L:
        dark = trim.mean() < main.mean(); ink = rgb(trim) if abs(trim.mean() - main.mean()) > .15 else (235, 235, 230); f = font(34); word = 'CAGEWORK'
        if S['cut'] == 'muayThai': d.text((160, band_h + 74), word, font=font(40), fill=ink, anchor='mm'); d.text((480, band_h + 74), word, font=font(40), fill=ink, anchor='mm')
        elif S['cut'] == 'board': t = Image.new('L', (230, 46), 0); ImageDraw.Draw(t).text((115, 23), word, font=f, fill=255, anchor='mm'); im.paste(ink, (238, 300), t.rotate(90, expand=True)); t2 = Image.new('L', (200, 40), 0); ImageDraw.Draw(t2).text((100, 20), word, font=font(30), fill=255, anchor='mm'); im.paste(ink, (380, 90), t2)
        else: d.text((480, 96), word, font=font(26), fill=ink, anchor='mm')
        # glove back: panel lines, corner-coloured tape goes on at run time through the tint swatch
        g = hexc(L['gloves']); d.rectangle((672, 0, 1023, 392), fill=rgb(g)); d.rounded_rectangle((744, 112, 920, 262), 26, outline=rgb(g, 2.3), width=4); d.line([(744, 186), (920, 186)], fill=rgb(g, 1.8), width=3); d.text((832, 150), 'CW', font=font(44), fill=(214, 214, 208), anchor='mm'); d.rectangle((672, 20, 1023, 98), fill=(196, 192, 182)); d.rectangle((672, 26, 1023, 92), fill=rgb(g, 1.5))
    hc = np.array(L['hairColor']) if L else np.array([.1, .09, .08]); sw = [(228, 224, 214), (30, 31, 35), (236, 234, 224), (150, 44, 48), rgb(np.clip(hc * 1.1 + .01, 0, 1)), (12, 12, 13), (52, 54, 60), (205, 200, 190), (20, 21, 24), (90, 24, 30)]
    for i, c in enumerate(sw): x, y = 672 + (i % 5) * 64, 400 + (i // 5) * 56; d.rectangle((x, y, x + 63, y + 55), fill=c)
    px = np.asarray(im).astype(float); r = np.random.default_rng(3); px[:, :640] *= 1 + .05 * (r.random((512, 640, 1)) - .5); Image.fromarray(np.clip(px, 0, 255).astype(np.uint8)).save(f'{OUT}/{sid}_k.webp', quality=84, method=6)

def referee(kit, B, J, b, n):
    y = b[:, 1]; k = B['hi'][1] / 1.8; arm = wsum([x + s for x in ('uarm', 'uarmT', 'delt', 'clav') for s in 'LR']); fore = wsum([x + s for x in ('farm', 'farmT') for s in 'LR']); tor = wsum(['hips', 'spine1', 'spine2', 'spine3', 'chest', 'upper', 'gluteL', 'gluteR', 'thighL', 'thighR']); neck = wsum(['neck']); waist = J['spine1'][1] + .02; sw = lambda i: (lambda p, nn: np.repeat(swatch(i), len(p), 0))
    ex = np.abs((b - J['farmL'] * np.where(b[:, :1] > 0, [1, 1, 1], [-1, 1, 1])) @ np.array([0, 1, 0])); shirt = (tor + arm + neck * .9 + fore * (y > J['farmL'][1] + .0) > .92) & (y > waist - .045) & (y < J['neck'][1] + .035); loose = .009 + .010 * sm(J['chest'][1] + .1, waist, y)
    shell(kit, b, n, shirt, loose, sw(8), .9, .8, it=6); tr = (wsum(['hips', 'spine1', 'spine2', 'gluteL', 'gluteR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR']) > .95) & (y < waist) & (y > .085); shell(kit, b, n, tr, .010 + .012 * sm(.55, .15, y), sw(5), .88, .8, it=8)
    foot = (wsum(['footL', 'footR', 'toeL', 'toeR', 'shinL', 'shinR']) > .95) & (y < .115); shell(kit, b, n, foot, np.full(NB, .009), sw(5), .5, .1, it=8, rim=.0)
    for s in 'LR':
        hd = (wsum(['hand' + s, 'farmT' + s, 'farm' + s] + fingers(s)) > .97) & (((b - J['hand' + s]) @ (J['f31' + s] - J['hand' + s])) / np.linalg.norm(J['f31' + s] - J['hand' + s]) > -.03); shell(kit, b, n, hd, np.full(NB, .0012), sw(1), .35, 0, it=1)
    return (shirt & (y > waist) & (y < J['neck'][1] + .01) & (arm < .5)) | tr | foot

def pack(sid, kit, extra, skip):
    v = np.concatenate(kit.v); uv = np.concatenate(kit.uv); m = np.concatenate(kit.m); w = np.concatenate(kit.w); t = np.concatenate(kit.t); i = np.argsort(-w, 1)[:, :4]; q = np.take_along_axis(w, i, 1); q /= q.sum(1, keepdims=True); qi = np.floor(q * 255 + .5).astype(int); qi[:, 0] += 255 - qi.sum(1)
    out = [v.astype(np.float32), uv.astype(np.float32), i.astype(np.uint8), np.clip(qi, 0, 255).astype(np.uint8), np.concatenate([m * 255, m * 0], 1).astype(np.uint8), t.astype(np.uint32)]; meta = dict(kv=len(v), kt=len(t))
    e = extra['eyes']; out += [e[0].astype(np.float32), e[1].astype(np.float32), e[2].astype(np.uint32), e[3].astype(np.uint32)]; meta.update(ev=len(e[0]), et=len(e[2])); h = extra['hair']; meta.update(hv=0, ht=0)
    if h: i = np.argsort(-h['w'], 1)[:, :4]; q = np.take_along_axis(h['w'], i, 1); q /= q.sum(1, keepdims=True); qi = np.floor(q * 255 + .5).astype(int); qi[:, 0] += 255 - qi.sum(1); out += [h['v'].astype(np.float32), h['n'].astype(np.float32), h['uv'].astype(np.float32), np.concatenate([np.stack([h['len'], h['kind']], 1), h['uv2']], 1).astype(np.float32), i.astype(np.uint8), np.clip(qi, 0, 255).astype(np.uint8), h['t'].astype(np.uint32)]; meta.update(hv=len(h['v']), ht=len(h['t']))
    drop = skip[QUADS].all(1); out.append(np.packbits(drop)); meta['drop'] = int(drop.sum())
    with open(f'{OUT}/{sid}.bin', 'wb') as fh:
        for a in out: fh.write(a.tobytes())
    return meta

def main():
    os.makedirs(OUT, exist_ok=True); R = roster(); meta = {}
    for sid in (sys.argv[1:] or META['bodies']):
        B = META['bodies'][sid]; J = {x: np.array(B['joints'][i]) for i, x in enumerate(BONES)}; v = np.load(f'/tmp/cagework_{sid}.npy'); b = v[:NB]; n = mh.vnormals(b, QUADS); f = R.get(sid); L = f['l'] if f else None; kit = Kit(); A = landmarks(v, J); skip = np.zeros(NB, bool)
        for part, sw in (('helper-upper-teeth', 0), ('helper-lower-teeth', 2)):
            q = F[part][:, :, 0]; u, inv = np.unique(q, return_inverse=True); q = inv.reshape(-1, 4); tv = v[u]
            if part.endswith('upper-teeth') and f: c = tv.mean(0); tv = c + (tv - c) * [1.07, 1.25, 1.10]  # the guard is thicker than the teeth it covers
            kit.add(tv, np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), np.eye(len(BONES))[[ID['jaw' if 'lower' in part else 'head']] * len(u)], swatch([1, 0, 3, 2][sum(map(ord, sid)) % 4] if f and sw == 0 else 7), .3, 0)
        if f:
            for s in 'LR':
                _, h = glove(kit, B, J, b, n, s); skip |= h
                if L['kneeSleeves'] and s == 'L' or sid == 'kobakhia' and L['kneeSleeves']: y = J['shin' + s][1]; band(kit, J, b, n, s, y + .115, y - .12, ('thigh', 'shin'), .0032, 1)
                if L['ankleSupports']: y = J['foot' + s][1]; m = (wsum(['shin' + s, 'foot' + s, 'toe' + s]) > .9) & (b[:, 1] < y + .10) & (b[:, 2] < J['toe' + s][2] - .045) & ~((b[:, 1] < y - .02) & (b[:, 2] < J['foot' + s][2] - .035)); shell(kit, b, n, m, np.full(NB, .0028), lambda p, nn: np.repeat(swatch(1), len(p), 0), .9, .5, it=1)
            skip |= shorts(kit, B, J, b, n, L['shorts']['cut'])
            if L['hair'] == 'topknot': bun(kit, B, J)
        else: skip |= referee(kit, B, J, b, n)
        meta[sid] = pack(sid, kit, dict(eyes=eyes(B), hair=hair(L or dict(hair='short', beard='none'), B, J, b, n, A)), skip); atlas(sid, L); print(sid, meta[sid], os.path.getsize(f'{OUT}/{sid}.bin') // 1024, 'KB')
    if len(sys.argv) == 1: json.dump(meta, open(f'{OUT}/kit.json', 'w'), separators=(',', ':'))
main()
