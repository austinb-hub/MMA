"""Stage 4: what they wear, built on each man's own skin so it deforms with him: MMA gloves with open fingers, three cuts of shorts,
knee sleeves, ankle supports, mouthguard, eyes, hair and beard shells; the referee's uniform.
usage: python3 tools/assets/kit.py -> public/assets/kit/<id>.bin + kit.json + <id>_k.webp"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh
from skins import BONES, ID, META, NB, QUADS, ROOT, TMP, W, beard_region, coverage, earzone, hexc, landmarks, roster, rows, scalp, sm
OUT = f'{ROOT}/public/assets/kit'
_, _, F = mh.base(); ALLW = np.load(f'{TMP}/headkicked_shared.npz')['W']
fingers = lambda s, j=None: [b for b in BONES if b[0] == 'f' and b[1].isdigit() and b.endswith(s) and (j is None or b[2] == str(j))]
wsum = lambda ns: W[:, [ID[n] for n in ns]].sum(1)

class Kit:
    """Accumulates parts. Per vertex: position, atlas uv, material (roughness, cloth sheen), four bones."""
    def __init__(s): s.v, s.uv, s.m, s.w, s.t, s.k, s.loose, s.n = [], [], [], [], [], [], [], 0
    def add(s, v, tris, w, uv, rough, sheen, mouth=0):
        n = len(v); s.k.append(np.full(n, mouth)); s.loose.append(np.zeros(n)); s.v.append(v); s.uv.append(np.broadcast_to(uv, (n, 2)).copy()); s.m.append(np.broadcast_to([rough, sheen], (n, 2)).copy()); s.w.append(w); s.t.append(np.asarray(tris).reshape(-1, 3) + s.n); s.n += n
def smooth_vals(a, quads, n, it):
    e = np.concatenate([quads[:, [i, (i + 1) % 4]] for i in range(4)]); e = np.concatenate([e, e[:, ::-1]]); c = np.bincount(e[:, 0], minlength=n)
    for _ in range(it): s = np.zeros_like(a); np.add.at(s, e[:, 0], a[e[:, 1]]); a = .5 * a + .5 * s / np.maximum(c, 1).reshape((-1,) + (1,) * (a.ndim - 1))
    return a

def unwrap(kit):
    """Faces of the last part that straddle the texture cut get their own copies of the vertices on the far side."""
    v, uv, m, w, t = kit.v[-1], kit.uv[-1], kit.m[-1], kit.w[-1], kit.t[-1]; o = kit.n - len(v); t = t - o; x = uv[t, 0]; bad = np.ptp(x, axis=1) > .3; low = bad[:, None] & (x < .3); ids, inv = np.unique(t[low], return_inverse=True); t = t.copy(); t[low] = len(v) + inv
    nu = uv[ids].copy(); nu[:, 0] += .625; kit.k[-1] = np.concatenate([kit.k[-1], kit.k[-1][ids]]); kit.loose[-1] = np.concatenate([kit.loose[-1], kit.loose[-1][ids]]); kit.v[-1] = np.concatenate([v, v[ids]]); kit.uv[-1] = np.concatenate([uv, nu]); kit.m[-1] = np.concatenate([m, m[ids]]); kit.w[-1] = np.concatenate([w, w[ids]]); kit.t[-1] = t + o; kit.n += len(ids)

drape_split = -1.  # height below which left and right legs must not cross, set by shorts()
def shell(kit, b, n, mask, offset, uvf, rough, sheen, it=2, rim=.0025, cuts=(), drape=0, field=None):
    """Cut the faces whose corners are all in `mask`, push them out by `offset`, close the edge with a turned-in rim.
    With `cuts` (values of `field`, by default height), faces that straddle a cut are trimmed to it, so hems are straight whatever the mesh does."""
    fld = b[:, 1] if field is None else field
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
                c = min(cuts, key=lambda h: abs(h - (fld[o] + fld[i]) / 2)); d = fld[o] - fld[i]; t = np.clip((c - fld[i]) / d, 0, 1) if abs(d) > 1e-6 else 0; P.append(b0[i] + (b0[o] - b0[i]) * t); Wt.append(W[i] * (1 - t) + W[o] * t)
            b[o] = np.mean(P, 0); WW[o] = np.mean(Wt, 0)
    used, inv = np.unique(q, return_inverse=True); q = inv.reshape(-1, 4)
    if drape:  # cloth, not paint: bridge the hollows between muscles, hang clear of the skin, and move with a blur of the body under it
        nn = smooth_vals(n[used], q, len(used), 14); nn /= np.linalg.norm(nn, axis=1, keepdims=True); hang = b[used]; e_ = np.concatenate([q[:, [i, (i + 1) % 4]] for i in range(4)]); ks = {tuple(x) for x in e_.tolist()}; rim_v = np.unique([x for x in e_.tolist() if (x[1], x[0]) not in ks]); sv = smooth_vals(hang, q, len(used), drape); sv[rim_v, 1] = hang[rim_v, 1]; d_ = ((sv - hang) * nn).sum(1); off_ = smooth_vals(offset[used], q, len(used), it); p_ = sv + nn * np.maximum(0, off_ - d_)[:, None]; p_[rim_v] = hang[rim_v] + nn[rim_v] * off_[rim_v][:, None]; p_[rim_v, 1] = hang[rim_v, 1]
        leg_ = p_[:, 1] < drape_split; e2 = np.sign(hang[:, 0]); p_[leg_, 0] = e2[leg_] * np.maximum(e2[leg_] * p_[leg_, 0], .0025); b = b.copy(); b[used] = p_; offset = np.zeros(NB); WW = WW.copy(); WW[used] = smooth_vals(WW[used], q, len(used), 10)
    off = smooth_vals(offset[used], q, len(used), it); sm_ = 0 if cuts else .35; p = smooth_vals(b[used], q, len(used), 1) * sm_ + b[used] * (1 - sm_) + n[used] * off[:, None]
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
    hand = wsum(['hand' + s, 'farmT' + s, 'farm' + s] + fingers(s)) > .97; F = np.where(hand, u + .046, -1.); thumb = wsum([f'f1{k}{s}' for k in (1, 2, 3)])
    for f in range(1, 6):  # each finger comes out of its own hole
        j1, j2 = J[f'f{f}1{s}'], J[f'f{f}2{s}']; d = (j2 - j1) / np.linalg.norm(j2 - j1); own = wsum([f'f{f}{k}{s}' for k in (1, 2, 3)]) > .5; F = np.where(own, np.minimum(F, (.033 if f > 1 else np.linalg.norm(j2 - j1) + .008) - (b - j1) @ d), F)
    palm = np.minimum.reduce([(n @ o - .25) * .03, u - .020, L - .004 - u, (.35 - thumb) * .05]); F = np.minimum(F, -palm); m = F > 0  # the palm is open for grappling: only the strap and the finger loops go round
    back = np.clip(-(n @ o), 0, 1); x = (b - kn) @ side
    # The padding is one block over the knuckles, thick at the front and gone at the wrist: it bridges the gaps between them and has a top of its own.
    up = (b - wr) @ -o; on = hand & (n @ o < .1) & (thumb < .3) & (np.abs(x) < .06); us = np.linspace(-.02, L + .05, 36); top = np.array([np.quantile(up[on & (np.abs(u - q) < .009)], .93) if (on & (np.abs(u - q) < .009)).sum() > 3 else 0 for q in us]); top = np.convolve(np.pad(top, 2, 'edge'), np.ones(5) / 5, 'valid')
    pad = sm(.026, .044, u) * sm(L + .034, L + .021, u) * sm(-.02, .35, -(n @ o)) * sm(.050, .036, np.abs(x)) * (1 - sm(.1, .5, thumb)); lift = np.clip(np.interp(u, us, top) - .0110 * (x / .042) ** 2 - up, 0, .012) + .0125 - .0045 * sm(.020, .042, np.abs(x)); b = b - o * (pad * lift)[:, None]
    strap = sm(-.046, -.042, u) * sm(-.006, -.010, u); off = .0034 + .0030 * pad + .0042 * strap + .0045 * thumb * back + .0025 * sm(.002, .03, u) * back
    def uv(p, nn): q = p - wr; a = q @ ax; c = q @ side; bk = (nn @ o) < .1; return np.stack([np.where(bk, (832 + c * 1500), 832 + 60 + c * 200) / 1024, np.where(bk, 40 + (a + .06) * 1500, 300 + a * 100) / 512], 1)
    return shell(kit, b, n, m, off, uv, .50, 0, it=2, rim=.0012, cuts=(0.,), field=F), (F > .006) & (u > -.03) & (u < L - .005)

CUT = {  # 'slacks' are the referee's trousers: down to the shoe, with a crease
 'slacks': (0, .013, .0045, .030),  # leg length (share of the thigh), how far the cloth stands off at the hem (m), depth of the folds (m), rise of the waist (m)
 'board': (.76, .030, .0085, .112), 'muayThai': (.45, .024, .0065, .118), 'vale': (.48, .0040, 0, .106)}
SPAN = {}  # waist, hem and fork of each man's shorts: the loader tucks the skin in between them
HEM = {}  # where each man's hem lies in the print, for the stitching along it
def shorts(kit, B, J, b, n, cut, sid):
    """A garment, not a second skin: a front and a back panel per side with real seams, an inseam, and a hem folded inwards. Rows lie at exact heights, so hems are straight whatever the body mesh does.
    The cloth hangs from the widest place above it. Returns the mask of skin that can be dropped because cloth always covers it."""
    k = B['hi'][1] / 1.8; length, gap, deep, rise = CUT[cut]; slack = cut == 'slacks'; T = ['hips', 'spine1', 'spine2', 'spine3', 'gluteL', 'gluteR', 'thighL', 'thighR']; tor = wsum(T) > .5; crotch = b[tor & (np.abs(b[:, 0]) < .012) & (b[:, 1] < J['hips'][1])][:, 1].min() - (.012 if cut != 'vale' else .003)
    waist = J['spine1'][1] + rise * k; L = J['thighL'][1] - J['shinL'][1]; hem = .050 if slack else J['thighL'][1] - L * length; K, KI = 26, 12  # columns from the middle of the front to the middle of the back, and round the inside of the leg
    tight = cut == 'vale'; band_ = {'muayThai': .055, 'board': .040, 'vale': .030, 'slacks': .034}[cut]; ys = np.concatenate([[waist, waist - .004, waist - band_ * .5, waist - band_, waist - band_ - .006], np.linspace(waist - band_ - .03, crotch, 11), np.linspace(crotch, hem + .024, 24 if slack else 11 if cut == 'board' else 8)[1:], [hem + .012, hem]]); nc = 5 + 10  # row index of the crotch
    from scipy.spatial import cKDTree
    body = np.nonzero((wsum(T + ['shinL', 'shinR']) > .6))[0]; out = []
    def outline(y, side, c, M=96, h=.016):
        fit = tight and y < waist - band_ - .008; near = .94 if fit else .2  # fitted cloth goes where the skin goes; the band bridges the hollow of the back
        """Radius of the body round c at this height, in M directions, hollows bridged: cloth does not go into them."""
        q = b[body]; q = q[np.abs(q[:, 1] - y) < h]; q = q[q[:, 0] * side > -.004] if side else q; a = np.arctan2(q[:, 0] - c[0], q[:, 2] - c[1]); r = np.hypot(q[:, 0] - c[0], q[:, 2] - c[1]); th = np.linspace(-np.pi, np.pi, M, endpoint=False); R = np.array([(r * np.where(np.cos(a - t) > near, np.cos(a - t), 0)).max() if len(r) else .1 for t in th]); R = np.interp(th, th[R > .02], R[R > .02], period=2 * np.pi)
        D = np.cos(th[:, None] - th[None]); R2 = np.min(np.where(D > .15, R[None] / np.maximum(D, .15), 9), 1); R2 = R if fit else R2; R2 = (np.roll(R2, 1) + 2 * R2 + np.roll(R2, -1)) / 4; return lambda t: np.interp((t + np.pi) % (2 * np.pi), np.append(th + np.pi, 2 * np.pi), np.append(R2, R2[0]))
    mids = [(lambda q: (q[:, 2].min() + q[:, 2].max()) / 2)(b[tor & (np.abs(b[:, 1] - y) < .014)]) for y in ys[:nc + 1]]; mids = np.polyval(np.polyfit(ys[:nc + 1], mids, 2), ys[:nc + 1])  # one even line, or the side seam steps from row to row
    for sd, e in (('L', 1), ('R', -1)):
        rows_o, rows_i, hang = [], [], None; phase = 1.3 if e > 0 else 4.1
        for r_, y in enumerate(ys):
            u = np.clip((waist - y) / (waist - hem), 0, 1); s_ = np.linspace(0, 1, K); proud = .0050 if y > waist - band_ - .002 else .0022; low = np.clip((crotch - y) / (crotch - hem), 0, 1); off = proud + (gap - proud) * (low ** .7 if not tight else 0) + (.006 * np.clip((waist - band_ - y) / .12, 0, 1) if not tight else 0)
            fold = deep * u ** 1.3 * (.6 * np.sin(s_ * 2 * np.pi * 3.2 + phase) + .4 * np.sin(s_ * 2 * np.pi * 5.7 + phase * 2.1 + u * 1.5)) * np.sin(np.pi * np.clip(s_ * 1.02, 0, 1)) ** .5
            if r_ <= nc:  # above the fork both sides share one outline round the hips
                c = np.array([0, mids[r_]]); f = outline(y, 0, c); th = e * s_ * np.pi; R = f(th) + off + fold; hang = None
                P = np.stack([c[0] + np.sin(th) * R, np.full(K, y), c[1] + np.cos(th) * R], 1); P[0, 0] = P[-1, 0] = 0
                if r_ == nc: fork = P; I = np.stack([np.zeros(KI), y - .004 * np.sin(np.linspace(0, np.pi, KI)), np.linspace(P[-1, 2], P[0, 2], KI)], 1); rows_i.append(I)
                rows_o.append(P); continue
            t = (J['thighL'][1] - y) / L; a, cc = J['thigh' + sd], J['shin' + sd]; ft = J['foot' + sd]; t2 = np.clip((cc[1] - y) / (cc[1] - ft[1]), 0, 1); c = np.array([a[0] + (cc[0] - a[0]) * t, a[2] + (cc[2] - a[2]) * t + .02]) if t < 1 else np.array([cc[0] + (ft[0] - cc[0]) * t2, cc[2] + (ft[2] - cc[2]) * t2 + .02 * (1 - t2)]); f = outline(y, e, c); ths = np.linspace(-np.pi, np.pi, 96, endpoint=False); body_r = f(ths) + off
            body_r = np.minimum(body_r, .058 + .030 * np.exp(-(ths / .9) ** 2)) + off if slack and t > 1.55 else body_r  # over the shoe, not round it
            hang = body_r if hang is None else np.maximum(body_r, hang - (.0045 if slack else .0010 if not tight else .05)); R_ = lambda x, h=hang: np.interp((x + np.pi) % (2 * np.pi), np.append(ths + np.pi, 2 * np.pi), np.append(h, h[0]))
            w = np.clip(low / .35, 0, 1); w = w * w * (3 - 2 * w); fr = -e * (.62 - .10 * w); bk = e * (np.pi + (.62 - .10 * w)); th = fr + (bk - fr) * s_; R = R_(th) + fold + (.0075 * low ** .5 * (np.exp(-(np.angle(np.exp(1j * th)) / .11) ** 2) + np.exp(-(np.angle(np.exp(1j * (th - np.pi))) / .11) ** 2)) if slack else 0); P = np.stack([c[0] + np.sin(th) * R, np.full(K, y), c[1] + np.cos(th) * R], 1); drop = fork.copy(); drop[:, 1] = y; P = drop * (1 - w) + P * w if low < .35 else P
            ti = np.linspace(0, 1, KI); thi = bk + (e * 2 * np.pi + fr - bk) * ti; Ri = R_(thi) + deep * low * .5 * np.sin(ti * 2 * np.pi * 2.4 + phase); I = np.stack([c[0] + np.sin(thi) * Ri, np.full(KI, y), c[1] + np.cos(thi) * Ri], 1); m = rows_i[0].copy(); m[:, 1] = y; I = m * (1 - w) + I * w if low < .35 else I; I[:, 0] = e * np.maximum(e * I[:, 0], .0035 * min(1, low * 8)); I[0], I[-1] = P[-1], P[0]; rows_o.append(P); rows_i.append(I)
        full = np.concatenate([rows_o[-1][:-1], rows_i[-1][:-1]]); c = full.mean(0)
        def fold_in(rows): row = rows[-1]; return [inset(row, .0022) + [0, -.0006, 0], inset(rows[-2], .0030), inset(rows[-3], .0034)]  # the lining lies inside the cloth at its own height, also where the leg flares
        def inset(row, by): inw = c - row; inw[:, 1] = 0; inw /= np.maximum(np.linalg.norm(inw, axis=1, keepdims=True), 1e-9); return row + inw * by
        O = np.array(rows_o + fold_in(rows_o)); In = np.array(rows_i + fold_in(rows_i)); Y = np.concatenate([ys, [hem, hem + .012, hem + .024]]); out.append((e, O, In, Y))
    tree = {e: (lambda ix: (cKDTree(b[ix]), ix))(body[b[body, 0] * e > -.002]) for e in (1, -1)}
    def weigh(P, e):
        """Moves with a blur of the skin beneath it. The shin has no say: a loose leg hangs from the thigh and does not bend at the knee."""
        t, ix = tree[e]; d, i = t.query(P, 14); near = tight | (P[:, 1] > waist - band_ - .02); d = np.where(near[:, None] & (np.arange(14) > 2), 9., d); w = 1 / (d + np.where(near, .003, .012)[:, None]) ** 2;  # the band grips him, the leg hangs
        w /= w.sum(1, keepdims=True); X = (W[ix[i]] * w[..., None]).sum(1); lg = 'L' if e > 0 else 'R'; X[:, ID['thigh' + lg]] += X[:, ID['shin' + lg]] * (not slack); X[:, ID['shin' + lg]] *= slack; other = 'R' if e > 0 else 'L'
        mid = np.abs(P[:, 0]) < .004; m = X.copy(); flip = [BONES.index(x[:-1] + ('R' if x[-1] == 'L' else 'L')) if x[-1] in 'LR' and x[:-1] + ('R' if x[-1] == 'L' else 'L') in ID else q_ for q_, x in enumerate(BONES)]; m = .5 * (X + X[:, flip]); X[mid] = m[mid]; f = 0 * P[:, 1] if slack or tight else sm(.10, .75, (crotch - P[:, 1]) / (crotch - hem)); X *= 1 - f[:, None]; X[:, ID['thigh' + lg]] += f; return X / X.sum(1, keepdims=True)
    px = lambda x, y: np.stack([x / 1024, y / 512], -1); vy = lambda Y: 30 + (waist - Y) / ((1.2 if slack else .68) * k) * 440
    def panel(G, Y, u, e, rough, sheen, skip=0):
        R_, C = G.shape[:2]; P = G.reshape(-1, 3); X = weigh(P, e).reshape(R_, C, -1)
        for _ in range(0 if tight else 5): X[1:-1] = .5 * X[1:-1] + .25 * (X[:-2] + X[2:])
        i = np.arange(R_ * C).reshape(R_, C); q = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4); q = q if e > 0 else q[:, ::-1]; kit.add(P, np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), X.reshape(-1, X.shape[-1]), px(np.repeat(u[None], R_, 0), np.repeat(np.clip(vy(Y), 1, 511)[:, None], C, 1)).reshape(-1, 2), rough, sheen, 0)
        kit.loose[-1] = (.35 if slack else 1.) * np.repeat(np.clip((crotch + .03 - np.minimum(Y, waist)) / max(.05, crotch - hem), 0, 1)[:, None], C, 1).reshape(-1) * (0 if tight else 1)
    HEM[sid] = float(vy(hem)); SPAN[sid] = [round(float(waist), 4), round(float(hem), 4), round(float(crotch), 4)]; rough, sheen = (.62, .35) if tight else (.80, .8); mid = K // 2
    for e, O, In, Y in out:
        s_ = np.linspace(0, 1, K); u = 160 + s_ * 320 if e > 0 else 160 - s_ * 320; panel(O[:, :mid + 1], Y, u[:mid + 1], e, rough, sheen); panel(O[:, mid:], Y, u[mid:] + (0 if e > 0 else 640), e, rough, sheen); panel(In, np.concatenate([Y[nc:]]), np.linspace(196, 214, KI), e, rough, sheen)
    leg = wsum(['thighL', 'thighR', 'gluteL', 'gluteR', 'shinL', 'shinR']); return tor & (b[:, 1] < waist - .008) & (b[:, 1] > crotch) | (leg > .45) & (b[:, 1] <= crotch + .02) & (b[:, 1] > hem + (.05 if slack else .052 if not tight else .003) * k)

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
 'bald': None, 'buzz': dict(top=.0055, side=.003, kind=0), 'short': dict(top=.014, side=.006, kind=1), 'curly': dict(top=.016, side=.010, kind=2), 'cornrows': dict(top=.008, side=.007, kind=3), 'topknot': dict(top=.010, side=.007, kind=4), 'mohawk': dict(top=.020, side=.0015, kind=1), 'long-tied': dict(top=.010, side=.007, kind=4)}
LENGTH = {}  # haircuts of the creator that are not simply short at the sides and longer on top (creator.py)
BEARD = {'none': 0, 'stubble': 0, 'goatee': .0062, 'full': .0075, 'moustache': .0045}  # the undercoat only: single hairs reach further
_SH = np.load(f'{TMP}/headkicked_shared.npz'); RV_POS, RV_UV, RV_INV = _SH['pos_of'], _SH['uv'], _SH['inv']
def hair(L, B, J, b, n, A):
    """Scalp and beard patches with length per vertex. Drawn as shells."""
    hi = np.array(B['hi']); h = HAIR[L['hair']]; ln = np.zeros(NB); kind = np.zeros(NB); head = wsum(['head', 'neck', 'jaw']); noear = 1 - earzone(b, J, hi)
    if h:
        sc, az, el = scalp(b, J, hi, L['hair']); den = coverage(b, J, hi, L['hair']) * head * noear; top = sm(.1, .95, el); ln = den ** .3 * (h['side'] + (h['top'] - h['side']) * top); kind[:] = h['kind']  # length comes quickly: where the hair ends is drawn by the fine picture of its density, not by the coarse corners of the mesh
        if L['hair'] == 'mohawk': strip = sm(.050, .012, np.abs(b[:, 0])) * sm(0, .25, sc) * sm(-.5, .1, el) * head; ln = np.maximum(den * h['side'], strip * h['top'] * np.interp(az, [0, 1.5, 3.1], [.95, 1, .7]))
        if L['hair'] == 'short': ln *= np.interp(az, [0, .6, 1.4, 3.1], [1.0, .95, .8, .75])
    if L['hair'] in LENGTH: ln = LENGTH[L['hair']](b, n, hi, ln, den, sc, az, el, head)
    bl = BEARD[L['beard']]
    if bl:
        r = beard_region(b, J, hi, A)[L['beard']] * noear; q = r * bl * (1 + .55 * sm(A['jawY'] + .02, A['jawY'] - .004, b[:, 1])); sel = q > ln; kind[sel] = 5; ln = np.maximum(ln, q)
    ln = smooth_vals(ln, QUADS, NB, 2)
    if bl:  # vertices round the beard belong to it, or its strands would change style along the edge
        g = (q > .0002).astype(float)
        for _ in range(2): f = g[QUADS].max(1); g = g.copy(); np.maximum.at(g, QUADS.ravel(), np.repeat(f, 4))
        kind[(g > 0) & (ln < .0035)] = 5
    keep = (ln[QUADS].max(1) > .0003); q = RV_INV[keep]; b, n, ln, kind, WR = b[RV_POS], n[RV_POS], ln[RV_POS], kind[RV_POS], W[RV_POS]
    if not len(q): return None
    used, inv = np.unique(q, return_inverse=True); q = inv.reshape(-1, 4); row, along = rows(b[used], J, hi); c = np.array([0, hi[1] - .098, J['head'][2] + .012]); d = b[used] - c; el = np.arccos(np.clip(d[:, 1] / np.linalg.norm(d, axis=1), -1, 1)); a = np.arctan2(d[:, 0], d[:, 2])
    beard = kind[used] == 5; uv = np.where(beard[:, None], np.stack([d[:, 0] * 1.0, d[:, 1]], 1), np.where(kind[used][:, None] == 3, np.stack([row, along], 1), np.stack([el * np.sin(a), el * np.cos(a)], 1) * .1))  # metres-ish over the scalp, equidistant from the crown
    return dict(v=b[used], n=n[used], w=WR[used], uv=uv, uv2=RV_UV[used], len=ln[used], kind=kind[used], t=np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]))

WHISKERS = {'full': (3000, .0135), 'goatee': (1150, .011), 'moustache': (500, .008), 'stubble': (3600, .0014)}  # how many, how long
GROW = {  # strands: how many, length against the shell under them, how far they lie over (0 stands, 1 flat), curl, width mm
 'bald': (0, 1, 0, 0, .1), 'buzz': (2600, 1.0, .35, 0, .16), 'short': (3000, 1.75, .62, .12, .20), 'curly': (3400, 2.0, .35, 1.0, .20), 'cornrows': (1100, .9, .8, .3, .11), 'topknot': (2600, 1.3, .93, .02, .13), 'mohawk': (3400, 2.0, .42, .12, .22), 'long-tied': (1700, 1.3, .93, .02, .16)}
CHEST = {'kobakhia': 1500, 'quintanal': 700, 'vaskelis': 650, 'achterberg': 260, 'referee': 300}
def strands(sid, L, B, J, b, n, A):
    """Single hairs, each growing out of one skin vertex so that it goes wherever the lips, the lids or a swelling take it. The shells underneath give the mass, these give the edge.
    Per strand: skin vertex, offset (tenths of a micron... packed), direction, length, width, curl, shade, kind (0 scalp, 1 beard, 2 brow, 3 upper lash, 4 lower lash, 5 body)."""
    from skins import noise
    rng = np.random.default_rng(sum(map(ord, sid))); hi = np.array(B['hi']); T = np.concatenate([QUADS[:, [0, 1, 2]], QUADS[:, [0, 2, 3]]]); RT = np.concatenate([RV_INV[:, [0, 1, 2]], RV_INV[:, [0, 2, 3]]]); area = np.linalg.norm(np.cross(b[T[:, 1]] - b[T[:, 0]], b[T[:, 2]] - b[T[:, 0]]), axis=1); O = []
    def sow(count, dens):
        """`count` points spread over the skin in proportion to a density per vertex."""
        w = area * np.maximum(dens[T].mean(1), 0); w[dens[T].max(1) <= .02] = 0
        if count < 1 or w.sum() <= 0: return None
        t = rng.choice(len(T), count, p=w / w.sum()); u = rng.random((count, 2)); f = u.sum(1) > 1; u[f] = 1 - u[f]; k = np.stack([1 - u.sum(1), u[:, 0], u[:, 1]], 1); P = (b[T[t]] * k[..., None]).sum(1); N = (n[T[t]] * k[..., None]).sum(1); N /= np.linalg.norm(N, axis=1, keepdims=True); D = (dens[T[t]] * k).sum(1); near = k.argmax(1); return P, N, D, RT[t, near], T[t, near]
    def put(P, root, base, d, ln, wd, curl, shade, kind): d = d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9); m = len(P); O.append((root, P - base, d, np.broadcast_to(ln, m), np.broadcast_to(wd, m), np.broadcast_to(curl, m), np.broadcast_to(shade, m), np.full(m, kind)))
    flat = lambda v, N: v - (v * N).sum(1, keepdims=True) * N
    unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)
    head = wsum(['head', 'neck', 'jaw']); noear = 1 - earzone(b, J, hi); st = L['hair']; cnt, kl, lie, curl, wd = GROW[st]; h = HAIR[st]; crown = np.array([0, hi[1] - .004, J['head'][2] - .035])
    if h and cnt:
        den = coverage(b, J, hi, st) * head * noear; r = sow(cnt, den ** .5)
        P, N, D, root, v0 = r; sc, az, el = scalp(P, J, hi, st); top = sm(.1, .95, el); ln = (h['side'] + (h['top'] - h['side']) * top) * (.18 + .82 * np.clip(D * 1.25, 0, 1)); away = unit(flat(P - crown, N))
        if st == 'mohawk': ln = np.maximum(h['side'], h['top'] * sm(.050, .012, np.abs(P[:, 0])) * np.interp(az, [0, 1.5, 3.1], [.95, 1, .7]) * sm(-.5, .1, el)) * (.35 + .65 * D); away = unit(flat(np.array([[0, .3, -1.]]) + 0 * P, N))
        if st in ('topknot', 'long-tied'): knot = P - np.array([0, hi[1] - .012, J['head'][2] - .055]); away = -unit(flat(knot, N)); ln = ln * (1 + 1.3 * np.exp(-(np.linalg.norm(knot, axis=1) / .05) ** 2))
        if st == 'short': away = unit(flat(np.stack([P[:, 0] * 3, 0 * el - .15, .10 + .25 * sm(.2, .9, el) + 0 * el], 1), N) + .5 * away)
        if st == 'cornrows': edge = sm(.35, .05, sc); keep = rng.random(len(P)) < .15 + .85 * edge; P, N, D, root, v0, ln, away = (x[keep] for x in (P, N, D, root, v0, ln, away)); ln = ln * .7
        keep = (ln * kl > (.0014 if st in ('topknot', 'long-tied') else .0024)) & (D > (.5 if st == 'cornrows' else .15)) if st != 'cornrows' else np.ones(len(P), bool); P, N, D, root, v0, ln, away = (x[keep] for x in (P, N, D, root, v0, ln, away)); jit = rng.normal(size=(len(P), 3)) * (.5 if st == 'curly' else .22); d = N * (1 - lie) + away * lie + jit * (1 - .6 * lie); put(P, root, b[v0], d, ln * kl * rng.uniform(.7, 1.15, len(P)), wd * (.42 + .58 * np.clip(D * 1.6, 0, 1)) * rng.uniform(.8, 1.2, len(P)), curl * rng.uniform(.6, 1.2, len(P)), rng.uniform(.75, 1.3, len(P)), 0)
    br = L['beard']; R = beard_region(b, J, hi, A)
    if br != 'none':
        q = R[br] * noear; c, l0 = WHISKERS[br]; P, N, D, root, v0 = sow(c, np.clip(q, 0, 1)); low = sm(A['jawY'] + .02, A['jawY'] - .004, P[:, 1]); lipy = np.exp(-((P[:, 1] - A['mouth'][1] - .012) / .012) ** 2) * (np.abs(P[:, 0]) < .03) * (P[:, 1] > A['mouth'][1])
        d = flat(np.stack([P[:, 0] * (2.5 + 14 * lipy), 0 * D - 1, 0 * D + .15], 1), N) * .75 + N * (.55 if br != 'stubble' else .9) + rng.normal(size=(len(P), 3)) * .2; ln = l0 * (.3 + .7 * np.clip(D, 0, 1)) * (1 + .5 * low) * (1 - .35 * lipy) * rng.uniform(.65, 1.2, len(P)); put(P, root, b[v0], d, ln, (.11 if br == 'stubble' else .15) * rng.uniform(.75, 1.2, len(P)), .35 * rng.random(len(P)), rng.uniform(.7, 1.45, len(P)), 1)
    # brows: from the root they stand up, over the arch they lie outward, at the tail they run down
    from skins import brow_shape
    for s, e in (('L', 1), ('R', -1)):
        eye = J['eye' + s]; near = (np.abs(b[:, 0] - eye[0]) < .034) & (np.abs(b[:, 1] - eye[1] - .02) < .024) & (b[:, 2] > eye[2] - .01) & (b[:, 0] * e > .003); w = brow_shape(sid, b, J, B, L)[0] * near; w = smooth_vals(w, QUADS, NB, 1) * near
        r = sow(9000, near.astype(float))
        P, N, D, root, v0 = r; w, t = brow_shape(sid, P, J, B, L); keep = rng.random(len(P)) < w * .9; P, N, root, v0, t = (x[keep] for x in (P, N, root, v0, t)); k = min(len(P), 520); P, N, root, v0, t = (x[:k] for x in (P, N, root, v0, t)); up = np.interp(t, [0, .2, .6, 1], [1.4, .7, .1, -.35])[:, None]
        put(P, root, b[v0], flat(np.array([[e, 0, 0.]]) + up * [0, 1., 0], N) + N * .22 + rng.normal(size=(len(P), 3)) * .10, np.interp(t, [0, .25, .7, 1], [.0050, .0072, .0068, .0045]) * rng.uniform(.75, 1.15, len(P)), .072 * rng.uniform(.75, 1.2, len(P)), .12, rng.uniform(.9, 1.6, len(P)), 2)
        # lashes stand in the rim of the lid: the skin nearest the eyeball, found by how it moves when the eye closes
        i, dd = mh.target(f"expression/units/caucasian/eye-{'left' if s == 'L' else 'right'}-closure"); m = (i < NB); i, dd = i[m], dd[m]; c, rad = np.array(B['eye'][s]['c']), B['eye'][s]['r']; q = b[i] - c; dist = np.linalg.norm(q, axis=1); ok = (dist < rad * 1.32) & (q[:, 2] > rad * .25)
        for upper in (True, False):
            cand = i[ok & ((dd[:, 1] < -.15 * np.abs(dd[:, 1]).max()) if upper else (q[:, 1] < -.05 * rad))]
            if not len(cand): continue
            Q = b[cand] - c; bins = np.clip(((Q[:, 0] / rad + 1.05) / 2.1 * 9).astype(int), 0, 8); rim = np.array([cand[bins == g][np.argmin((Q[bins == g][:, 1] if upper else -Q[bins == g][:, 1]) - .3 * Q[bins == g][:, 2])] for g in range(9) if (bins == g).any()]); rim = rim[np.argsort(b[rim, 0])]
            m = 62 if upper else 34; u = np.sort(rng.random(m)) * (len(rim) - 1.001); a0 = u.astype(int); f = (u - a0)[:, None]; P = b[rim[a0]] * (1 - f) + b[rim[a0 + 1]] * f; v0 = np.where(f[:, 0] < .5, rim[a0], rim[a0 + 1]); fan = (P[:, 0] - c[0]) / rad; first = np.zeros(NB, int); first[RV_POS] = np.arange(len(RV_POS))
            put(P, first[v0], b[v0], np.stack([fan * .75, (.42 if upper else -.5) + 0 * fan, 1 + 0 * fan], 1) + rng.normal(size=(m, 3)) * .07, (.0076 if upper else .0042) * rng.uniform(.7, 1.1, m) * (.75 + .25 * np.abs(fan)), .13, .55 if upper else .3, .55, 3 if upper else 4)
    c = CHEST.get(sid, 0)
    if c:
        g = lambda p, s: np.exp(-(((b - p) / s) ** 2).sum(1)); trunk = wsum(['chest', 'upper', 'spine1', 'spine2', 'spine3', 'hips']); fr = np.clip(n[:, 2] * 2, 0, 1); dens = trunk * fr * (g(np.array([.045, J['uarmL'][1] - .09, J['upper'][2] + .15]), [.075, .075, .12]) + g(np.array([-.045, J['uarmL'][1] - .09, J['upper'][2] + .15]), [.075, .075, .12]) + .9 * g(np.array([0, J['spine2'][1], J['spine2'][2] + .15]), [.020, .13, .10])); limb = .30 * (wsum(['farmL', 'farmR', 'farmTL', 'farmTR']) * np.clip(-n[:, 2] * .5 + .7, 0, 1) + .8 * wsum(['shinL', 'shinR']))
        P, N, D, root, v0 = sow(c, dens + limb); lb = D * 0 + 1; arm = (np.abs(P[:, 0]) > J['uarmL'][0] + .02); side = np.sign(P[:, 0])[:, None]; d = np.where(arm[:, None], flat(np.stack([np.sign(P[:, 0]) * .3, 0 * lb - .8, 0 * lb - .3], 1), N), flat(np.concatenate([side * -.55, 0 * side - .75, 0 * side], 1), N)) + N * .35 + rng.normal(size=(len(P), 3)) * .28
        put(P, root, b[v0], d, np.where(arm | (P[:, 1] < J['hips'][1]), .009, .014) * rng.uniform(.6, 1.2, len(P)), .055 * rng.uniform(.8, 1.2, len(P)), .8 * rng.random(len(P)), rng.uniform(.8, 1.3, len(P)), 5)
    root, off, d, ln, w, cu, sh, kd = (np.concatenate(x) for x in zip(*O)); o = rng.permutation(len(root)); q8 = lambda x, k: np.clip(np.round(x * k), 0, 255).astype(np.uint8)  # shuffled, so that any first part of them is a thinner head of the same hair
    return dict(root=root[o].astype(np.uint16), off=np.clip(np.round(off[o] / .02 * 32767), -32767, 32767).astype(np.int16), dir=np.round(d[o] * 127).astype(np.int8), how=np.stack([q8(ln[o], 255 / .05), q8(w[o], 255 / .4), q8(cu[o], 255 / 1.2), q8(sh[o], 255 / 1.6)], 1), kind=kd[o].astype(np.uint8))

def bun(kit, B, J, skin=None, up=.80):
    """Tied hair at the back of the crown, as on the people of MMAnager: a ball of wound locks a good third of which lies in the hair it is tied from."""
    hi = B['hi']; m0 = np.array([0, hi[1] - .098, J['head'][2] + .012]); d0 = np.array([0, np.sin(up), -np.cos(up)]); q0 = skin[np.abs(skin[:, 0]) < .02] - m0; far = (q0 @ d0)[np.linalg.norm(q0 - (q0 @ d0)[:, None] * d0, axis=1) < .02].max(); c = m0 + d0 * (far + .006); v, t, uv = [], [], []; N, R = 32, 18; x0, y0 = 672 + 4 * 64, 400; cs, sn = np.cos(up - np.pi / 2), np.sin(up - np.pi / 2)
    for i in range(R + 1):
        a = np.pi * i / R
        for j in range(N + 1):
            h = j / N * 2 * np.pi; wind = h * 2 + a * 5; r = np.array([.0300, .0265, .0300]) * (1 + .055 * np.sin(wind) + .03 * np.sin(h * 3 - a * 4)); q = np.array([np.sin(a) * np.cos(h), np.cos(a), np.sin(a) * np.sin(h)]) * r + [0, .0085, 0]
            v.append(c + [q[0], q[1] * cs - q[2] * sn, q[1] * sn + q[2] * cs]); uv.append([(x0 + 3 + 57 * (.5 + .5 * np.sin(a * 1.5))) / 1024, (y0 + 3 + 49 * abs((wind / np.pi) % 2 - 1)) / 512])
    for i in range(R):
        for j in range(N): a, b_, c_, d = i * (N + 1) + j, i * (N + 1) + j + 1, (i + 1) * (N + 1) + j, (i + 1) * (N + 1) + j + 1; t += [[a, c_, b_], [b_, c_, d]]
    P = np.array(v); T = np.array(t); f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); m = P[T].mean(1) - P.mean(0); T = T if (f * m).sum() > 0 else T[:, ::-1]
    w = np.zeros((len(v), len(BONES))); w[:, ID['head']] = 1; kit.add(P, T.tolist(), w, np.array(uv), .58, .3)
def locks(im, hh, hc, Q):
    """Hair lying side by side, for the swatch the knot is wrapped in: thin lines of different shade that run a little askew."""
    x, y, w, h = (672 + 4 * 64) * Q, 400 * Q, 64 * Q, 56 * Q; r = np.random.default_rng(8); Y, X_ = np.mgrid[0:h, 0:w]; s = Y + 2.2 * Q * np.sin(X_ / w * 6.28 + Y / h * 9); n = r.random((3, 512)); f = sum(k * np.interp((s * fr) % 511, np.arange(512), n[i]) for i, (fr, k) in enumerate(((.8 / Q, .5), (2.2 / Q, .3), (.25 / Q, .4)))) / 1.2; f = np.clip((f - .5) * 2.4 + .5, 0, 1)
    c = np.clip(np.array(hc)[None, None] * (.45 + 1.5 * f[..., None] ** 1.6) + .008 + .05 * f[..., None] ** 4, 0, 1); im.paste(Image.fromarray((c * 255).astype(np.uint8)), (x, y)); hh.paste(Image.fromarray((96 + 80 * f).astype(np.uint8)), (x, y))

def atlas(sid, L):
    """Prints and relief. RGB is the cloth, A its height (128 = level, 4 mm full scale): seams, stitches, ribbing, quilting. Coordinates are in the 1024x512 layout; a fighter's is drawn twice as large."""
    from scipy.ndimage import gaussian_filter
    Q = 2 if L else 1; im = Image.new('RGB', (1024 * Q, 512 * Q), (24, 24, 26)); hh = Image.new('L', im.size, 128); d, g = ImageDraw.Draw(im), ImageDraw.Draw(hh); font = lambda s: ImageFont.truetype('/usr/share/fonts/truetype/google-fonts/Poppins-Bold.ttf', int(s * Q)); rgb = lambda c, k=1.0: tuple(int(min(1, x * k) * 255) for x in c); X = lambda *a: [v * Q for v in a]; P2 = lambda ps: [(x * Q, y * Q) for x, y in ps]
    S = L['shorts'] if L else dict(cut='ref', main='#1b1c21', trim='#2a2c31'); main, trim = hexc(S['main']), hexc(S['trim']); cut = S['cut']; bh = {'muayThai': 35.5, 'board': 26, 'vale': 19.5, 'ref': 13}.get(cut, 0); top = 30; d.rectangle(X(0, 0, 640, 512), fill=rgb(main)); apart = abs(trim.mean() - main.mean()) > .15
    def stitch(ps, col, w=1.0, dash=5):
        """A row of thread, with the cloth pulled down along it."""
        g.line(P2(ps), fill=92, width=int(3.2 * Q))
        for (x0, y0), (x1, y1) in zip(ps[:-1], ps[1:]):
            m = max(1, int(np.hypot(x1 - x0, y1 - y0) / dash))
            for k in range(m): a, c = k / m, (k + .62) / m; q = P2([(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a), (x0 + (x1 - x0) * c, y0 + (y1 - y0) * c)]); d.line(q, fill=col, width=max(1, int(w * Q))); g.line(q, fill=150, width=max(1, int(w * Q)))
    if L:
        thread = rgb(trim, .8) if apart else rgb(main, 1.8); ink = rgb(trim) if apart else (235, 235, 230)
        for cx in (0, 320, 640):  # side seams a quarter turn from the front (x = 160)
            if cut == 'board': d.polygon(P2([(cx - 20, top), (cx + 20, top), (cx + 34, 512), (cx - 34, 512)]), fill=rgb(trim)); [stitch([(cx + e * 21.5, top), (cx + e * 35.5, 512)], thread) for e in (-1, 1)]
            elif cut == 'muayThai': d.rectangle(X(cx - 15, top, cx + 15, 512), fill=rgb(trim)); d.rectangle(X(cx - 8, top, cx + 8, 512), fill=rgb(main, .72)); [stitch([(cx + e * 17, top), (cx + e * 17, 512)], thread) for e in (-1, 1)]
            else: d.polygon(P2([(cx - 26, top), (cx + 26, top), (cx + 15, 512), (cx - 15, 512)]), fill=rgb(trim)); [stitch([(cx + e * 27.5, top), (cx + e * 16.5, 512)], thread) for e in (-1, 1)]
            g.line(P2([(cx, top), (cx, 512)]), fill=88, width=int(2 * Q))
        stitch([(480, top + bh), (480, 512)], rgb(main, .8)); stitch([(160, top + bh), (160, 170)], rgb(main, .8)); hem_ = HEM[sid] - 13; stitch([(0, hem_), (640, hem_)], thread, 1.0, 4); g.line(P2([(0, hem_ + 6), (640, hem_ + 6)]), fill=146, width=int(7 * Q))
        d.rectangle(X(0, 0, 640, top + bh), fill=rgb(trim)); g.rectangle(X(0, 0, 640, top + bh), fill=150)
        for y in range(0, int(top + bh), 4): g.line(P2([(0, y), (640, y)]), fill=112, width=Q); d.line(P2([(0, y), (640, y)]), fill=rgb(trim, .88), width=Q)
        stitch([(0, top + bh + 1.5), (640, top + bh + 1.5)], rgb(trim, .7), 1., 4); d.text(X(160, top + bh / 2), 'HEADKICKED', font=font({'muayThai': 18, 'board': 14, 'vale': 11}[cut]), fill=rgb(main) if apart else (225, 225, 220), anchor='mm')
        # on the outside of the thigh the cloth lies flat; across the seat it would be pulled apart
        if cut == 'board':
            t = Image.new('L', (200 * Q, 40 * Q), 0); ImageDraw.Draw(t).text(X(100, 20), 'HEADKICKED', font=font(26), fill=255, anchor='mm'); t = t.rotate(90, expand=True); im.paste(ink, (238 * Q, 210 * Q), t); d.text(X(66, 330), 'HK', font=font(34), fill=ink, anchor='mm')
            for x in (108, 212): g.line(P2([(x, top + bh), (x - (x - 160) * .1, top + bh + 16)]), fill=108, width=int(2 * Q))
            for e in (-1, 1): q = P2([(160 + e * 3, top + bh * .8), (160 + e * 7, top + bh + 30)]); d.line(q, fill=(225, 222, 212), width=int(2.4 * Q)); g.line(q, fill=225, width=int(2.6 * Q))
        elif cut == 'muayThai': [d.text(X(x, top + bh + (hem_ - 20 - top - bh) * .5), 'HK', font=font(34), fill=ink, anchor='mm') for x in (244, 76)]; d.rectangle(X(0, hem_ - 18, 640, hem_ - 13), fill=rgb(trim))
        else: d.text(X(250, top + bh + (hem_ - top - bh) * .55), 'HK', font=font(26), fill=ink, anchor='mm')
        im.paste(im.crop((0, 0, 32 * Q, 512 * Q)), (640 * Q, 0)); hh.paste(hh.crop((0, 0, 32 * Q, 512 * Q)), (640 * Q, 0))
        # gloves: x = 832 is the middle of the back of the hand, 1.5 px a millimetre; y = 40 + (from the wrist + 60 mm)
        gl = hexc(L['gloves']); hi_, lo_ = rgb(gl, 1.75), rgb(gl, .62); d.rectangle(X(672, 0, 1023, 392), fill=rgb(gl)); g.rectangle(X(672, 0, 1023, 392), fill=128)
        for y0, y1 in ((184, 252), (256, 304)):  # the block over the knuckles, scored between the fingers and once across where it bends
            for x0, x1 in ((770, 799), (802, 831), (834, 863), (866, 894)):
                for q in range(6): g.rounded_rectangle(X(x0 + q * 1.6, y0 + q * 1.6, x1 - q * 1.6, y1 - q * 1.6), 6 * Q, fill=134 + q * 9)
                d.rounded_rectangle(X(x0, y0, x1, y1), 6 * Q, outline=lo_, width=Q)
        stitch([(764, 179), (900, 179), (900, 306)], hi_, .9, 4); stitch([(764, 179), (764, 306)], hi_, .9, 4); stitch([(700, 124), (964, 124)], hi_, .8, 4)
        for x in (786, 878): g.line(P2([(x, 126), (x + (832 - x) * -.12, 178)]), fill=112, width=int(1.6 * Q))
        t = Image.new('L', (60 * Q, 26 * Q), 0); ImageDraw.Draw(t).text(X(30, 13), 'HK', font=font(24), fill=255, anchor='mm'); im.paste((226, 226, 220), (802 * Q, 138 * Q), t.rotate(180))
        # wrist: strap, then tape in the corner's colour, wound at a slant
        g.rectangle(X(672, 26, 1023, 100), fill=138); [g.line(P2([(672, y), (1023, y + 9)]), fill=108, width=int(1.6 * Q)) for y in range(20, 98, 13)]
        for y in range(300, 392, 5): g.line(P2([(672, y), (1023, y)]), fill=116, width=Q)
    if not L: d.rectangle(X(0, 0, 672, top + bh), fill=(13, 13, 14)); d.rectangle(X(151, top - 6, 169, top + bh), fill=(150, 146, 134)); d.rectangle(X(155, top - 1, 165, top + bh - 4), fill=(13, 13, 14)); [d.line(P2([(x, top + bh), (x, 512)]), fill=(15, 15, 18), width=2) for x in (0, 320, 640)]  # belt, buckle, side seams
    hc = np.array(L['hairColor']) if L else np.array([.1, .09, .08]); sw = [(228, 224, 214), (30, 31, 35), (236, 234, 224), (150, 44, 48), rgb(np.clip(hc * 1.1 + .01, 0, 1)), (36, 38, 44), (52, 54, 60), (205, 200, 190), (38, 40, 45), (122, 112, 98)]
    for i, c in enumerate(sw): x, y = 672 + (i % 5) * 64, 400 + (i // 5) * 56; d.rectangle(X(x, y, x + 63, y + 55), fill=c)
    if L: locks(im, hh, hc, Q)
    r = np.random.default_rng(3); px = np.asarray(im).astype(float); hp = np.asarray(hh.filter(ImageFilter.GaussianBlur(.7 * Q))).astype(float)
    if L:
        wv = 640 * Q; soft = {'board': 22, 'muayThai': 18, 'vale': 6}[cut]; c1 = gaussian_filter(r.normal(size=(512 * Q, wv)), (6 * Q, 22 * Q), mode='wrap'); c2 = gaussian_filter(r.normal(size=(512 * Q, wv)), (22 * Q, 5 * Q), mode='wrap'); fade = np.clip((np.arange(512 * Q) / Q - top - bh) / 40, 0, 1)[:, None]; hp[:, :wv] += fade * soft * (c1 / c1.std() * .6 + c2 / c2.std())  # soft creases, across at the hip and down the leg
        Image.fromarray(np.clip(np.dstack([px, hp]), 0, 255).astype(np.uint8), 'RGBA').save(f'{OUT}/{sid}_k.webp', quality=78, alpha_quality=100, method=6); return
    Image.fromarray(np.clip(px, 0, 255).astype(np.uint8)).save(f'{OUT}/{sid}_k.webp', quality=84, method=6)

def shoe(kit, B, J, b, s):
    """Low black trainer lofted round the foot: rounded box sections from heel to toe on a flat sole."""
    e = 1 if s == 'L' else -1; fo = b[(wsum(['foot' + s, 'toe' + s]) > .5)]; z0, z1 = fo[:, 2].min() - .008, fo[:, 2].max() + .010; Z = np.linspace(0, 1, 15); M = 18; v, w, t = [], [], []; an, to = J['foot' + s], J['toe' + s]
    for i, u in enumerate(Z):
        z = z0 + (z1 - z0) * u; near = fo[np.abs(fo[:, 2] - np.clip(z, z0 + .015, z1 - .018)) < .02]; lo_, hi_ = near[:, 0].min(), near[:, 0].max(); c = (lo_ + hi_) / 2; end = min(1, np.sqrt(np.clip(min(u, 1 - u) * 9, 0, 1)) + .04); hw = ((hi_ - lo_) / 2 + .006) * end; top = np.interp(u, [0, .12, .3, .5, .75, .92, 1], [.075, .098, .100, .082, .060, .047, .030]) * B['hi'][1] / 1.8
        for j in range(M): a = j / M * 2 * np.pi; x, y = np.cos(a), np.sin(a); x = np.sign(x) * abs(x) ** .55; y = np.sign(y) * abs(y) ** (.5 if y < 0 else .85); v.append([c + hw * x * (1.05 if y < -.2 else 1 - .25 * max(0, y)), max(.0, top * (y + 1) / 2), z]); q = np.zeros(len(BONES)); f = sm(to[2] - .025, to[2] + .025, z); q[ID['toe' + s]] = f; q[ID['foot' + s]] = 1 - f; w.append(q)
    n = len(v); v += [[(v[0][0] + v[9][0]) / 2, .04, z0 - .002], [(v[-18][0] + v[-9][0]) / 2, .02, z1 + .002]]; w += [w[0], w[-1]]
    for i in range(len(Z) - 1):
        for j in range(M): a, b_, c_, d = i * M + j, i * M + (j + 1) % M, (i + 1) * M + j, (i + 1) * M + (j + 1) % M; t += [[a, b_, c_], [b_, d, c_]]
    for j in range(M): t += [[n, (j + 1) % M, j], [n + 1, (len(Z) - 1) * M + j, (len(Z) - 1) * M + (j + 1) % M]]
    v = np.array(v); uv = np.where(v[:, 1:2] < .016, swatch(7), swatch(6)); kit.add(v, t, np.array(w), uv, .5, .1)

def collar(kit, B, J, b):
    """A polo collar: stands up round the neck, folds over and lies down to two points either side of an open button."""
    from scipy.spatial import cKDTree
    nk = J['neck']; ok = np.nonzero(wsum(['neck', 'upper', 'clavL', 'clavR', 'head']) > .5)[0]; M = 44; th = np.linspace(.20, 2 * np.pi - .20, M); rows_ = []
    def ring(y, th_):
        q = b[ok]; q = q[np.abs(q[:, 1] - y) < .014]; q = q[np.hypot(q[:, 0], q[:, 2] - nk[2]) < .098]; c = np.array([0, (q[:, 2].min() + q[:, 2].max()) / 2]); a = np.arctan2(q[:, 0], q[:, 2] - c[1]); r_ = np.hypot(q[:, 0], q[:, 2] - c[1]); return c, np.array([(r_ * np.where(np.cos(a - t) > .75, np.cos(a - t), 0)).max() for t in th_])
    front = np.exp(-(np.minimum(th, 2 * np.pi - th) / .55) ** 2)
    for up, off in ((-.012, .003), (.014, .004), (.018, .0055), (.013, .008), (-.004, .0115), (-.017, .0125)):
        c, R = ring(nk[1] + .012 + max(up, 0), th); R = np.convolve(np.pad(R, 2, 'edge'), np.ones(5) / 5, 'valid') + off; Y = nk[1] + .012 + up - .030 * front - (.024 * front if up < -.01 and off > .03 else 0) + .012 * (1 - np.cos(th)) / 2; rows_.append(np.stack([c[0] + np.sin(th) * R, Y, c[1] + np.cos(th) * R + .006 * front], 1))
    G = np.array(rows_); P = G.reshape(-1, 3); t = cKDTree(b[ok]); d, i = t.query(P, 8); w = 1 / (d + .01) ** 2; w /= w.sum(1, keepdims=True); X = (W[ok[i]] * w[..., None]).sum(1); X[:, ID['upper']] += X[:, ID['head']]; X[:, ID['head']] = 0; X[:, ID['upper']] += .6 * X[:, ID['neck']]; X[:, ID['neck']] *= .4
    i = np.arange(len(P)).reshape(len(rows_), M); q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4); kit.add(P, np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), X / X.sum(1, keepdims=True), swatch(6), .9, .8)

def referee(kit, B, J, b, n):
    """Black shirt to above the elbow, trousers over the shoe, thin nitrile gloves. Every hem is a clean cut through a distance field."""
    global drape_split
    drape_split = -1.; y = b[:, 1]; k = B['hi'][1] / 1.8; waist = J['spine1'][1] + .02; sw = lambda i: (lambda p, nn: np.repeat(swatch(i), len(p), 0)); arm = np.zeros(NB); reach = np.full(NB, 1.)
    for s in 'LR': a, c = J['uarm' + s], J['farm' + s]; L = np.linalg.norm(c - a); t = (b - a) @ (c - a) / L; on = wsum([x + s for x in ('uarm', 'uarmT', 'farm', 'farmT', 'hand')] + fingers(s)); reach = np.where(on > .5, L * .80 - t, reach); arm = np.maximum(arm, on)
    nk = J['neck'][1]; line = nk + .004 - .30 * (b[:, 2] - J['neck'][2]) - y  # the neckline drops toward the throat
    F = np.minimum(np.minimum(y - (waist - .012), line), reach); shirt = F > 0; loose = np.where(arm > .5, .0145 + .012 * sm(.075, .0, reach), .0065 + .011 * np.exp(-((y - waist - .085) / .055) ** 2)) * np.where(arm > .5, 1, sm(waist + .005, waist + .045, y) * .82 + .18);  # tucked in and a little full over the belt; the sleeve opens toward its hem
    shell(kit, b, n, shirt, loose, sw(8), .92, .8, it=8, cuts=(0.,), field=F, drape=24)
    collar(kit, B, J, b); shirt_ = shirt & (line > .02); legs_ = shorts(kit, B, J, b, n, 'slacks', 'referee')
    foot = (y < .125) & (arm < .1); hands = np.zeros(NB, bool)
    for s in 'LR':
        shoe(kit, B, J, b, s); ax = J['f31' + s] - J['hand' + s]; F = (b - J['hand' + s]) @ ax / np.linalg.norm(ax) + .045; hd = (wsum(['hand' + s, 'farmT' + s, 'farm' + s] + fingers(s)) > .9) & (F > 0); shell(kit, b, n, hd, np.full(NB, .0011), sw(1), .3, 0, it=1, cuts=(0.,), field=F); hands |= hd & (F > .02)
    return shirt_ & (np.minimum(y - waist, reach - .03) > 0) | legs_ | foot & (y < .10) | hands

def pack(sid, kit, extra, skip):
    v = np.concatenate(kit.v); uv = np.concatenate(kit.uv); m = np.concatenate(kit.m); w = np.concatenate(kit.w); t = np.concatenate(kit.t); i = np.argsort(-w, 1)[:, :4]; q = np.take_along_axis(w, i, 1); q /= q.sum(1, keepdims=True); qi = np.floor(q * 255 + .5).astype(int); qi[:, 0] += 255 - qi.sum(1)
    out = [v.astype(np.float32), uv.astype(np.float32), i.astype(np.uint8), np.clip(qi, 0, 255).astype(np.uint8), np.concatenate([m * 255, np.concatenate(kit.k)[:, None] * 255, np.concatenate(kit.loose)[:, None] * 40], 1).astype(np.uint8), t.astype(np.uint32)]; meta = dict(kv=len(v), kt=len(t))
    e = extra['eyes']; out += [e[0].astype(np.float32), e[1].astype(np.float32), e[2].astype(np.uint32), e[3].astype(np.uint32)]; meta.update(ev=len(e[0]), et=len(e[2])); h = extra['hair']; meta.update(hv=0, ht=0)
    if h: i = np.argsort(-h['w'], 1)[:, :4]; q = np.take_along_axis(h['w'], i, 1); q /= q.sum(1, keepdims=True); qi = np.floor(q * 255 + .5).astype(int); qi[:, 0] += 255 - qi.sum(1); out += [h['v'].astype(np.float32), h['n'].astype(np.float32), h['uv'].astype(np.float32), np.concatenate([np.stack([h['len'], h['kind']], 1), h['uv2']], 1).astype(np.float32), i.astype(np.uint8), np.clip(qi, 0, 255).astype(np.uint8), h['t'].astype(np.uint32)]; meta.update(hv=len(h['v']), ht=len(h['t']))
    drop = skip[QUADS].all(1); out.append(np.packbits(drop)); meta['drop'] = int(drop.sum()); S = extra['strands']; meta['sn'] = len(S['root']); out += [S['root'], S['off'], S['dir'], S['how'], S['kind']]
    with open(f'{OUT}/{sid}.bin', 'wb') as fh:
        for a in out: fh.write(a.tobytes())
    return meta

def main():
    os.makedirs(OUT, exist_ok=True); R = roster(); meta = {}
    for sid in (sys.argv[1:] or META['bodies']):
        B = META['bodies'][sid]; J = {x: np.array(B['joints'][i]) for i, x in enumerate(BONES)}; v = np.load(f'{TMP}/headkicked_{sid}.npy'); b = v[:NB]; n = mh.vnormals(b, QUADS); f = R.get(sid); L = f['l'] if f else None; kit = Kit(); A = landmarks(v, J); skip = np.zeros(NB, bool)
        for part, sw in (('helper-upper-teeth', 0), ('helper-lower-teeth', 2)):
            q = F[part][:, :, 0]; u, inv = np.unique(q, return_inverse=True); q = inv.reshape(-1, 4); tv = v[u].copy(); fr = tv[:, 2] > tv[:, 2].max() - .012  # the rows end in tall blocks at the back teeth: cut both to the height of the front, or they stand in the open mouth
            if 'lower' in part: tv[:, 1] = np.minimum(tv[:, 1], tv[fr, 1].max())
            else: tv[:, 1] = np.maximum(tv[:, 1], tv[fr, 1].min())
            if part.endswith('upper-teeth') and f: c = tv.mean(0); tv = c + (tv - c) * [1.05, 1.0, 1.06]  # the guard is thicker than the teeth it covers
            keep = tv[q][:, :, 2].min(1) > tv[:, 2].max() - (.034 if 'upper' in part else .020); q = q[keep]; u2, inv = np.unique(q, return_inverse=True); q = inv.reshape(-1, 4); tv = tv[u2]; u = u[u2]  # the mouth is shallower than the rows: what lies further back would stand through its wall
            kit.add(tv, np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), np.eye(len(BONES))[[ID['jaw' if 'lower' in part else 'head']] * len(u)], swatch([1, 0, 3, 2][sum(map(ord, sid)) % 4] if f and sw == 0 else 9), .45, 0, 1)
        if f:
            for s in 'LR':
                _, h = glove(kit, B, J, b, n, s); skip |= h
                if L['kneeSleeves'] and s == 'L' or sid == 'kobakhia' and L['kneeSleeves']: y = J['shin' + s][1]; band(kit, J, b, n, s, y + .115, y - .12, ('thigh', 'shin'), .0032, 1)
                if L['ankleSupports']: y = J['foot' + s][1]; heel = np.hypot(b[:, 1] - (y - .055), b[:, 2] - (J['foot' + s][2] - .058)) - .040; lie_ = np.where(wsum(['shin' + s, 'foot' + s, 'toe' + s]) > .9, np.minimum.reduce([y + .10 - b[:, 1], J['toe' + s][2] - .045 - b[:, 2], heel]), -1.); shell(kit, b, n, lie_ > 0, np.full(NB, .0030), lambda p, nn: np.repeat(swatch(1), len(p), 0), .9, .5, it=1, cuts=(0.,), field=lie_)  # open at heel and toes, every edge a clean curve
            skip |= shorts(kit, B, J, b, n, L['shorts']['cut'], sid)
            if L['hair'] == 'topknot': bun(kit, B, J, b)
        else: skip |= referee(kit, B, J, b, n)
        meta[sid] = pack(sid, kit, dict(eyes=eyes(B), hair=hair(L or dict(hair='short', beard='none'), B, J, b, n, A), strands=strands(sid, L or dict(hair='short', beard='none'), B, J, b, n, A)), skip); meta[sid]['shorts'] = SPAN.get(sid, [0, 0, 0]); atlas(sid, L); print(sid, meta[sid], os.path.getsize(f'{OUT}/{sid}.bin') // 1024, 'KB')
    if len(sys.argv) == 1: json.dump(meta, open(f'{OUT}/kit.json', 'w'), separators=(',', ':'))
if __name__ == '__main__': main()
