"""Stage 4: what they wear, built on each man's own skin so it deforms with him: MMA gloves with open fingers, three cuts of shorts,
knee sleeves, ankle supports, mouthguard, eyes, hair and beard shells; the referee's uniform.
usage: python3 tools/assets/kit.py -> public/assets/kit/<id>.bin + kit.json + <id>_k.webp"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh
from skins import BONES, ID, META, NB, QUADS, ROOT, W, beard_region, coverage, earzone, hexc, landmarks, roster, rows, scalp, sm
OUT = f'{ROOT}/public/assets/kit'
_, _, F = mh.base(); ALLW = np.load('/tmp/cagework_shared.npz')['W']
fingers = lambda s, j=None: [b for b in BONES if b[0] == 'f' and b[1].isdigit() and b.endswith(s) and (j is None or b[2] == str(j))]
wsum = lambda ns: W[:, [ID[n] for n in ns]].sum(1)

class Kit:
    """Accumulates parts. Per vertex: position, atlas uv, material (roughness, cloth sheen), four bones."""
    def __init__(s): s.v, s.uv, s.m, s.w, s.t, s.k, s.n = [], [], [], [], [], [], 0
    def add(s, v, tris, w, uv, rough, sheen, mouth=0):
        n = len(v); s.k.append(np.full(n, mouth)); s.v.append(v); s.uv.append(np.broadcast_to(uv, (n, 2)).copy()); s.m.append(np.broadcast_to([rough, sheen], (n, 2)).copy()); s.w.append(w); s.t.append(np.asarray(tris).reshape(-1, 3) + s.n); s.n += n
def smooth_vals(a, quads, n, it):
    e = np.concatenate([quads[:, [i, (i + 1) % 4]] for i in range(4)]); e = np.concatenate([e, e[:, ::-1]]); c = np.bincount(e[:, 0], minlength=n)
    for _ in range(it): s = np.zeros_like(a); np.add.at(s, e[:, 0], a[e[:, 1]]); a = .5 * a + .5 * s / np.maximum(c, 1).reshape((-1,) + (1,) * (a.ndim - 1))
    return a

def unwrap(kit):
    """Faces of the last part that straddle the texture cut get their own copies of the vertices on the far side."""
    v, uv, m, w, t = kit.v[-1], kit.uv[-1], kit.m[-1], kit.w[-1], kit.t[-1]; o = kit.n - len(v); t = t - o; x = uv[t, 0]; bad = np.ptp(x, axis=1) > .3; low = bad[:, None] & (x < .3); ids, inv = np.unique(t[low], return_inverse=True); t = t.copy(); t[low] = len(v) + inv
    nu = uv[ids].copy(); nu[:, 0] += .625; kit.k[-1] = np.concatenate([kit.k[-1], kit.k[-1][ids]]); kit.v[-1] = np.concatenate([v, v[ids]]); kit.uv[-1] = np.concatenate([uv, nu]); kit.m[-1] = np.concatenate([m, m[ids]]); kit.w[-1] = np.concatenate([w, w[ids]]); kit.t[-1] = t + o; kit.n += len(ids)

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
    global drape_split
    LEN = {'board': .72, 'muayThai': .42}[cut]; L = J['thighL'][1] - J['shinL'][1]; hem = J['thighL'][1] - L * LEN; leg = wsum(['thighL', 'thighR', 'gluteL', 'gluteR', 'shinL', 'shinR']); u = np.clip((J['hips'][1] - b[:, 1]) / (J['hips'][1] - hem), 0, 1); th = np.arctan2(b[:, 0], b[:, 2] - J['hips'][2] - .02)
    m = (wsum(T + ['shinL', 'shinR']) > .6) & (b[:, 1] < waist) & (b[:, 1] > hem); far = {'board': .024, 'muayThai': .040}[cut] * k; fold = 1 + (.28 if cut == 'muayThai' else .22) * np.sin(th * 6 + np.sign(b[:, 0])) * u; off = (.0035 + (far - .0035) * u ** 1.15) * fold; outer = np.clip(n[:, 0] * np.sign(b[:, 0]) + .55, .25, 1); off *= np.where(b[:, 1] < crotch + .03, outer, 1)
    drape_split = crotch + .004; n0 = kit.n; uv0 = lambda p, nn: uvt(np.arctan2(p[:, 0], p[:, 2] - J['hips'][2] - .02), p[:, 1]); shell(kit, b, n, m, off, uv0, .78, .8, it=2, rim=.003, cuts=(waist, hem), drape=7)
    # the inside of the leg is plain cloth: wrapping the print round there would put a side stripe on it
    v, uv, mt, w, t = kit.v[-1], kit.uv[-1], kit.m[-1], kit.w[-1], kit.t[-1] - n0; c = v[t].mean(1); fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-9); inner = (c[:, 1] < crotch + .015) & (fn[:, 0] * np.sign(c[:, 0]) < -.25) | (np.abs(c[:, 0]) < .03) & (c[:, 1] < crotch + .03); ids, inv = np.unique(t[inner], return_inverse=True); t = t.copy(); t[inner] = len(v) + inv.reshape(-1, 3); plain = np.repeat([[205 / 1024, 200 / 512]], len(ids), 0)
    kit.v[-1] = np.concatenate([v, v[ids]]); kit.uv[-1] = np.concatenate([uv, plain]); kit.m[-1] = np.concatenate([mt, mt[ids]]); kit.k[-1] = np.concatenate([kit.k[-1], kit.k[-1][ids]]); kit.w[-1] = np.concatenate([w, w[ids]]); kit.t[-1] = t + n0; kit.n += len(ids); unwrap(kit)
    return tor & (b[:, 1] < waist - .015) & (b[:, 1] > crotch) | (leg > .45) & (b[:, 1] <= crotch + .02) & (b[:, 1] > hem + .055 * k)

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
 'bald': None, 'buzz': dict(top=.0055, side=.003, kind=0), 'short': dict(top=.024, side=.007, kind=1), 'curly': dict(top=.030, side=.015, kind=2), 'cornrows': dict(top=.008, side=.007, kind=3), 'topknot': dict(top=.010, side=.007, kind=4), 'mohawk': dict(top=.040, side=.002, kind=1), 'long-tied': dict(top=.010, side=.007, kind=4)}
BEARD = {'none': 0, 'stubble': 0, 'goatee': .011, 'full': .013, 'moustache': .008}
_SH = np.load('/tmp/cagework_shared.npz'); RV_POS, RV_UV, RV_INV = _SH['pos_of'], _SH['uv'], _SH['inv']
def hair(L, B, J, b, n, A):
    """Scalp and beard patches with length per vertex. Drawn as shells."""
    hi = np.array(B['hi']); h = HAIR[L['hair']]; ln = np.zeros(NB); kind = np.zeros(NB); head = wsum(['head', 'neck', 'jaw']); noear = 1 - earzone(b, J, hi)
    if h:
        sc, az, el = scalp(b, J, hi, L['hair']); den = coverage(b, J, hi, L['hair']) * head * noear; top = sm(.1, .95, el); ln = den ** .8 * (h['side'] + (h['top'] - h['side']) * top); kind[:] = h['kind']  # hair starts at nothing on the hairline and gains its length inside it, so there is no step
        if L['hair'] == 'mohawk': strip = sm(.050, .012, np.abs(b[:, 0])) * sm(0, .25, sc) * sm(-.5, .1, el) * head; ln = np.maximum(den * h['side'], strip * h['top'] * np.interp(az, [0, 1.5, 3.1], [.95, 1, .7]))
        if L['hair'] == 'short': ln *= np.interp(az, [0, .6, 1.4, 3.1], [1.0, .95, .8, .75])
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
        if S['cut'] == 'muayThai': d.text((236, band_h + 176), 'CW', font=font(54), fill=ink, anchor='mm'); d.text((480, band_h + 74), word, font=font(40), fill=ink, anchor='mm')  # front mark on the thigh: the fold between the legs swallows anything across the middle
        elif S['cut'] == 'board': t = Image.new('L', (230, 46), 0); ImageDraw.Draw(t).text((115, 23), word, font=f, fill=255, anchor='mm'); im.paste(ink, (238, 300), t.rotate(90, expand=True)); t2 = Image.new('L', (200, 40), 0); ImageDraw.Draw(t2).text((100, 20), word, font=font(30), fill=255, anchor='mm'); im.paste(ink, (380, 90), t2)
        else: d.text((480, 96), word, font=font(26), fill=ink, anchor='mm')
        # glove back: panel lines, corner-coloured tape goes on at run time through the tint swatch
        g = hexc(L['gloves']); d.rectangle((672, 0, 1023, 392), fill=rgb(g)); d.rounded_rectangle((744, 112, 920, 262), 26, outline=rgb(g, 2.3), width=4); d.line([(744, 186), (920, 186)], fill=rgb(g, 1.8), width=3); tag = Image.new('L', (90, 56), 0); ImageDraw.Draw(tag).text((45, 28), 'CW', font=font(44), fill=255, anchor='mm'); im.paste((214, 214, 208), (787, 122), tag.rotate(180));  # reads upright when the fist is up d.rectangle((672, 20, 1023, 98), fill=(196, 192, 182)); d.rectangle((672, 26, 1023, 92), fill=rgb(g, 1.5))
    hc = np.array(L['hairColor']) if L else np.array([.1, .09, .08]); sw = [(228, 224, 214), (30, 31, 35), (236, 234, 224), (150, 44, 48), rgb(np.clip(hc * 1.1 + .01, 0, 1)), (36, 38, 44), (52, 54, 60), (205, 200, 190), (50, 53, 60), (122, 112, 98)]
    for i, c in enumerate(sw): x, y = 672 + (i % 5) * 64, 400 + (i // 5) * 56; d.rectangle((x, y, x + 63, y + 55), fill=c)
    px = np.asarray(im).astype(float); r = np.random.default_rng(3); px[:, :640] *= 1 + .05 * (r.random((512, 640, 1)) - .5); Image.fromarray(np.clip(px, 0, 255).astype(np.uint8)).save(f'{OUT}/{sid}_k.webp', quality=84, method=6)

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

def referee(kit, B, J, b, n):
    """Black shirt to above the elbow, trousers over the shoe, thin nitrile gloves. Every hem is a clean cut through a distance field."""
    global drape_split
    drape_split = -1.; y = b[:, 1]; k = B['hi'][1] / 1.8; waist = J['spine1'][1] + .02; sw = lambda i: (lambda p, nn: np.repeat(swatch(i), len(p), 0)); arm = np.zeros(NB); reach = np.full(NB, 1.)
    for s in 'LR': a, c = J['uarm' + s], J['farm' + s]; L = np.linalg.norm(c - a); t = (b - a) @ (c - a) / L; on = wsum([x + s for x in ('uarm', 'uarmT', 'farm', 'farmT', 'hand')] + fingers(s)); reach = np.where(on > .5, L * .80 - t, reach); arm = np.maximum(arm, on)
    F = np.minimum(np.minimum(y - (waist - .05), J['neck'][1] + .012 - y), reach); shirt = (F > 0) & (wsum(['head', 'jaw']) < .3); shell(kit, b, n, shirt, .010 + .008 * sm(J['chest'][1] + .1, waist, y) + .006 * (arm > .5), sw(8), .9, .8, it=5, cuts=(0.,), field=F, drape=16)
    drape_split = J['hips'][1] - .10 * k; F = np.minimum(waist - y, y - .052); tr = (F > 0) & (arm < .4); shell(kit, b, n, tr, .009 + .016 * sm(.55, .12, y), sw(5), .88, .8, it=5, cuts=(0.,), field=F, drape=8); drape_split = -1.
    foot = (y < .125) & (arm < .1); hands = np.zeros(NB, bool)
    for s in 'LR':
        shoe(kit, B, J, b, s); ax = J['f31' + s] - J['hand' + s]; F = (b - J['hand' + s]) @ ax / np.linalg.norm(ax) + .045; hd = (wsum(['hand' + s, 'farmT' + s, 'farm' + s] + fingers(s)) > .9) & (F > 0); shell(kit, b, n, hd, np.full(NB, .0011), sw(1), .3, 0, it=1, cuts=(0.,), field=F); hands |= hd & (F > .02)
    return shirt & (np.minimum(np.minimum(y - waist, J['neck'][1] + .01 - y), reach - .03) > 0) | tr & (y > .10) & (y < waist - .02) | foot & (y < .10) | hands

def pack(sid, kit, extra, skip):
    v = np.concatenate(kit.v); uv = np.concatenate(kit.uv); m = np.concatenate(kit.m); w = np.concatenate(kit.w); t = np.concatenate(kit.t); i = np.argsort(-w, 1)[:, :4]; q = np.take_along_axis(w, i, 1); q /= q.sum(1, keepdims=True); qi = np.floor(q * 255 + .5).astype(int); qi[:, 0] += 255 - qi.sum(1)
    out = [v.astype(np.float32), uv.astype(np.float32), i.astype(np.uint8), np.clip(qi, 0, 255).astype(np.uint8), np.concatenate([m * 255, np.concatenate(kit.k)[:, None] * 255, m[:, :1] * 0], 1).astype(np.uint8), t.astype(np.uint32)]; meta = dict(kv=len(v), kt=len(t))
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
            q = F[part][:, :, 0]; u, inv = np.unique(q, return_inverse=True); q = inv.reshape(-1, 4); tv = v[u].copy(); fr = tv[:, 2] > tv[:, 2].max() - .012  # the rows end in tall blocks at the back teeth: cut both to the height of the front, or they stand in the open mouth
            if 'lower' in part: tv[:, 1] = np.minimum(tv[:, 1], tv[fr, 1].max())
            else: tv[:, 1] = np.maximum(tv[:, 1], tv[fr, 1].min())
            if part.endswith('upper-teeth') and f: c = tv.mean(0); tv = c + (tv - c) * [1.07, 1.25, 1.10]  # the guard is thicker than the teeth it covers
            keep = tv[q][:, :, 2].min(1) > tv[:, 2].max() - (.034 if 'upper' in part else .020); q = q[keep]; u2, inv = np.unique(q, return_inverse=True); q = inv.reshape(-1, 4); tv = tv[u2]; u = u[u2]  # the mouth is shallower than the rows: what lies further back would stand through its wall
            kit.add(tv, np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), np.eye(len(BONES))[[ID['jaw' if 'lower' in part else 'head']] * len(u)], swatch([1, 0, 3, 2][sum(map(ord, sid)) % 4] if f and sw == 0 else 9), .45, 0, 1)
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
