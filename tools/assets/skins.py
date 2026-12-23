"""Stage 3: paint the skin. Everything is evaluated per texel in bind-pose space (3D noise, landmarks), so there are no UV seams.
Writes per fighter: <id>_a.webp (albedo), <id>_m.webp (R ambient occlusion, G oiliness, B hair/stubble density), and shared detail_n.webp.
usage: python3 tools/assets/skins.py [id ...]"""
import functools, json, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh
HERE = os.path.dirname(os.path.abspath(__file__)); TMP = os.environ.get('HEADKICKED_TMP', '/tmp')
ROOT = os.path.abspath(f'{HERE}/../..'); OUT = f'{ROOT}/public/assets/skin'; NB = 13380; SIZE = 2048
SH = np.load(f'{TMP}/headkicked_shared.npz'); META = json.load(open(f'{ROOT}/public/assets/bodies/bodies.json')); BONES = [b['name'] for b in META['bones']]; ID = {n: i for i, n in enumerate(BONES)}
W = SH['W'][:NB]; QUADS = SH['quads'][:, :, 0]; INV = SH['inv']; UV = SH['uv']; TRI = np.concatenate([QUADS[:, [0, 1, 2]], QUADS[:, [0, 2, 3]]]); TUV = np.concatenate([INV[:, [0, 1, 2]], INV[:, [0, 2, 3]]])

def roster():
    js = "import('./src/data/roster.ts').then(m=>console.log(JSON.stringify(m.ROSTER.map(f=>({id:f.id,p:f.physique,l:f.look})))))"
    return {f['id']: f for f in json.loads(subprocess.run(['npx', 'tsx', '-e', js], cwd=ROOT, capture_output=True, text=True, check=True).stdout)}

# ------------------------------------------------------------------ texel lookup, shared by everybody
def texels(S):
    idm = Image.new('RGB', (S, S), (255, 255, 255)); d = ImageDraw.Draw(idm); p = UV * S - .5
    for i, t in enumerate(TUV): d.polygon([tuple(p[k]) for k in t], fill=(i & 255, i >> 8 & 255, i >> 16), outline=(i & 255, i >> 8 & 255, i >> 16))
    a = np.asarray(idm).astype(int); tid = a[..., 0] | a[..., 1] << 8 | a[..., 2] << 16; ys, xs = np.nonzero(tid < len(TRI)); t = tid[ys, xs]
    A, B, C = (p[TUV[t, k]] for k in range(3)); P = np.stack([xs, ys], 1).astype(float)
    v0, v1, v2 = B - A, C - A, P - A; den = v0[:, 0] * v1[:, 1] - v1[:, 0] * v0[:, 1]; den[np.abs(den) < 1e-9] = 1e-9
    b = (v2[:, 0] * v1[:, 1] - v1[:, 0] * v2[:, 1]) / den; c = (v0[:, 0] * v2[:, 1] - v2[:, 0] * v0[:, 1]) / den; w = np.clip(np.stack([1 - b - c, b, c], 1), 0, 1); w /= w.sum(1, keepdims=True)
    return ys, xs, TRI[t], w.astype(np.float32)
YS, XS, TV, TW = texels(SIZE)
interp = lambda a: (a[TV] * (TW[..., None] if a.ndim == 2 else TW)).sum(1)
def image(vals, S=SIZE):
    """Texel values -> image with colours bled past the island edges, so mipmaps never pull in black."""
    im = np.zeros((S, S) + vals.shape[1:], np.float32); im[YS, XS] = vals; m = np.zeros((S, S), bool); m[YS, XS] = True
    i = distance_transform_edt(~m, return_distances=False, return_indices=True); return im[i[0], i[1]]

# ------------------------------------------------------------------ noise
_r = np.random.default_rng(11); PERM = _r.random((64, 64, 64)).astype(np.float32)
def noise(p, f, seed=0):
    q = p * f + seed * 17.13; i = np.floor(q).astype(int); t = (q - i).astype(np.float32); t = t * t * (3 - 2 * t); i &= 63; j = (i + 1) & 63
    g = lambda a, b, c: PERM[a, b, c]; x, y, z = t[:, 0], t[:, 1], t[:, 2]
    l = lambda a, b, k: a + (b - a) * k
    return l(l(l(g(i[:, 0], i[:, 1], i[:, 2]), g(j[:, 0], i[:, 1], i[:, 2]), x), l(g(i[:, 0], j[:, 1], i[:, 2]), g(j[:, 0], j[:, 1], i[:, 2]), x), y),
             l(l(g(i[:, 0], i[:, 1], j[:, 2]), g(j[:, 0], i[:, 1], j[:, 2]), x), l(g(i[:, 0], j[:, 1], j[:, 2]), g(j[:, 0], j[:, 1], j[:, 2]), x), y), z)
def fbm(p, f, n=4, seed=0): return sum(noise(p, f * 2 ** k, seed + k) / 2 ** k for k in range(n)) / sum(1 / 2 ** k for k in range(n))
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def tmask(names, scale=1.0, cap=1.0):
    """Soft per-vertex mask from how much some morphs move each vertex: free, artist-made regions for lips, nose, ears, brows."""
    m = np.zeros(NB)
    for n in names:
        i, d = mh.target(n); l = np.linalg.norm(d, axis=1); k = i < NB; m[i[k]] = np.maximum(m[i[k]], l[k] / l.max())
    return np.clip(m * scale, 0, cap)
hexc = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
def seg(p, a, b):
    d = b - a; t = np.clip(((p - a) @ d) / (d @ d), 0, 1); return np.linalg.norm(p - a - t[:, None] * d, axis=1), t

# ------------------------------------------------------------------ hair regions, also used by hair.py
RECESS = dict(short=.10, buzz=.05, curly=.0, cornrows=.02, topknot=.0, mohawk=.04, bald=.0)
CUTS = {}  # haircuts of the creator with edges of their own (creator.py): density from (points, elevation, azimuth, distance to the hairline, density)
def scalp(P, J, hi, style):
    """1 on the hair-bearing scalp. P bind positions. Hairline from elevation over the brow as a function of azimuth round the head."""
    c = np.array([0, hi[1] - .098, J['head'][2] + .012]); d = P - c; az = np.abs(np.arctan2(d[:, 0], d[:, 2])); el = np.arctan2(d[:, 1], np.hypot(d[:, 0], d[:, 2]))
    recess = RECESS.get(style, 0)
    # forehead, receding corner, temple point, sideburn in front of the ear, over the ear, nape. A smooth curve: straight pieces read as a cut-out.
    line = _hairline(recess)(np.clip(az, 0, 3.15)); wob = (.16 * (fbm(P, 30, 3, 51) - .5) + .22 * (fbm(P, 170, 3, 52) - .5))
    return el - line - wob, az, el
@functools.lru_cache(None)
def _hairline(recess): return PchipInterpolator([0, .30, .56, .74, .88, .98, 1.06, 1.14, 1.22, 1.30, 1.38, 1.62, 1.80, 2.15, 2.7, 3.15], [.36, .39 + recess * .8, .42 + recess, .38 + recess * .8, .24 + recess * .3, .08, -.06, -.17, -.30, -.40, -.12, -.12, -.36, -.54, -.62, -.60])
HAIRCUT = {  # how the sides are cut: share of full density at three heights (elevation -.45, 0, .45) and width of the hairline's own fade, radians
 'short': ((.0, .42, 1), .38), 'buzz': ((.0, .40, .92), .42), 'mohawk': ((.0, .25, .42), .26), 'curly': ((.15, .75, 1), .34), 'cornrows': ((.6, 1, 1), .13), 'topknot': ((.05, .60, 1), .24), 'long-tied': ((.15, .80, 1), .20), 'bald': ((0, .3, .4), .3)}
def coverage(P, J, hi, style):
    """How much hair grows here, 0..1: thins out over a couple of centimetres at every edge, faded up the sides the way a barber does it."""
    sc, az, el = scalp(P, J, hi, style); (lo_, mid, up), wd = HAIRCUT[style]; side = np.interp(el, [-.45, 0, .45], [lo_, mid, up]); back = np.interp(az, [0, .7, 1.0], [1, .6, 0]); den = sm(0, wd, sc) * (side * (1 - back) + back)
    if style == 'mohawk': den = np.maximum(den, sm(0, wd, sc) * sm(.050, .016, np.abs(P[:, 0])) * (el > -.5))
    if style in CUTS: den = CUTS[style](P, el, az, sc, den)
    return np.clip(den, 0, 1)
def rows(P, J, hi):
    """Cornrows run from the hairline over the crown to the nape. Returns the row number (whole at the middle of a braid) and the place along it (m)."""
    c = np.array([0, hi[1] - .098, J['head'][2] + .012]); d = P - c; t = np.arctan2(d[:, 0], np.maximum(d[:, 1] + .045, .004)) / .215; return t, d[:, 2] - d[:, 1] * .4
def earzone(P, J, hi):
    """1 on the ear itself, 0 on the skull and cheek round it (the morph mask EAR also covers the sideburn)."""
    _, az, el = scalp(P, J, hi, ''); return sm(1.12, .92, np.hypot((az - 1.45) / .25, (el + .42) / .31))
def beard_region(P, J, hi, A):
    """Signed-ish masks for beard, moustache, goatee from mouth, jaw and ear landmarks."""
    mo, ch, ey = A['mouth'], A['chin'], J['eyeL']; x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; mw = A['mouthW']; ear = A['ear']
    # cheek line falls from the ear to the corner of the moustache
    t = np.clip((x - mw) / max(1e-3, ear[0] - mw), 0, 1); line = mo[1] + .012 + t * (ear[1] - .004 - mo[1] - .012) - .016 * np.sin(np.pi * t)
    jawl = A['jawY'] - .012 + np.clip(x / ear[0], 0, 1) ** 2 * .03  # fades out under the jaw
    front = sm(ear[2] - .014, ear[2] + .012, z); full = sm(.015, -.024, y - line) * sm(jawl - .055, jawl - .012, y) * front
    lip = np.hypot((x) / (mw * .98), (y - mo[1]) / .0095); full *= sm(.95, 1.45, lip)
    must = sm(1.05, 1.3, lip) * sm(mw * 1.38, mw * 1.0, x) * sm(mo[1] - .012, mo[1] - .002, y) * sm(mo[1] + .0235, mo[1] + .018, y) * sm(ch[2] - .035, ch[2] - .02, z)
    phil = sm(.0, .004, np.abs(P[:, 0])) * .5 + .5
    goat = sm(mw * 1.2, mw * .72, x) * sm(mo[1] - .004, mo[1] - .012, y) * sm(A['jawY'] - .03, A['jawY'] - .012, y) * front; goat = np.maximum(goat * sm(1.0, 1.3, lip), must * .9)
    out = dict(full=np.maximum(full, must * phil), stubble=np.maximum(full, must * phil), goatee=goat, moustache=must * phil, none=full * 0)
    for k, f in SHAVES.items(): out[k] = f(P, A, full, must * phil, goat, jawl, mw)
    return out
SHAVES = {}  # more beards, for the creator

BROWS = {}  # arch and thickness of the creator's brows
def brow_shape(sid, P, J, B, L):
    """Density of the eyebrows 0..1 at points P, and the place along them (0 at the nose, 1 at the tail). Paint and single hairs both follow it."""
    seed = sum(map(ord, sid)) % 97; ex, ey, ez = np.abs(J['eyeL'][0]), J['eyeL'][1], J['eyeL'][2]; r = B['eye']['L']['r']; X, Y = np.abs(P[:, 0]), P[:, 1]; asym = .0012 * np.sign(P[:, 0]) * (1 if seed % 2 else -1); t = (X - (ex - 1.12 * r)) / (2.75 * r); arch = BROWS[sid][0] if sid in BROWS else {'obiora': .0045, 'rawhiti': .003, 'kobakhia': -.001, 'quintanal': .0005}.get(sid, .002)
    yb = ey + 1.12 * r + asym + arch * np.sin(np.pi * np.clip(t, 0, 1)) * 1.6 + .0018 * np.clip(t, 0, 1) - .0045 * np.clip(t - .72, 0, 1) * 3; thick = (BROWS[sid][1] if sid in BROWS else {'kobakhia': .0062, 'rawhiti': .0050, 'quintanal': .0056, 'vaskelis': .0046, 'obiora': .0038, 'varnhagen': .0038}.get(sid, .0042)) * np.interp(t, [-.05, .12, .6, 1.05], [.62, 1, .78, .2])
    w = sm(1.25, .35, np.abs(Y - yb) / thick) * sm(-.10, .10, t) * sm(1.10, .85, t) * (P[:, 2] > ez - .02)
    if sid == 'kobakhia': w = np.maximum(w, .22 * sm(.0050, .001, np.abs(Y - yb)) * (t <= .05) * (P[:, 2] > ez))
    if sid == 'quintanal': w *= 1 - .95 * sm(.045, .02, np.abs(t - .66 - .25 * (Y - yb) / thick * .3)) * (P[:, 0] > 0)  # old scar through the left brow
    return w, t
LIP = tmask(['mouth/mouth-upperlip-volume-incr', 'mouth/mouth-lowerlip-volume-incr'], 1.6); NOSE = tmask(['nose/nose-volume-incr', 'nose/nose-point-width-incr'], 1.2); EAR = sm(.62, .86, np.maximum(tmask(['ears/l-ear-scale-incr']), tmask(['ears/r-ear-scale-incr']))); CHEEK = np.maximum(tmask(['cheek/l-cheek-volume-incr'], 1.1), tmask(['cheek/r-cheek-volume-incr'], 1.1)); BAG = np.maximum(tmask(['eyes/l-eye-bag-incr'], 1.2), tmask(['eyes/r-eye-bag-incr'], 1.2))

def landmarks(v, J):
    b = v[:NB]; lips = np.nonzero(LIP > .55)[0]; mo = b[lips].mean(0); ew = b[EAR > .4]; ear = np.array([np.abs(ew[:, 0]).min() + .004, np.median(ew[:, 1]), ew[:, 2].max()])
    m = (W[:, ID['jaw']] > .5) & (np.abs(b[:, 0]) < .02) & (b[:, 2] > mo[2] - .03); ch = b[m][np.argmin(b[m][:, 1] - .5 * b[m][:, 2])]
    return dict(mouth=mo, mouthW=float(np.abs(b[lips][:, 0]).max()), chin=ch, jawY=float(ch[1]), ear=ear)

def inner_mouth(v, b):
    """1 on the walls of the mouth: points that, looking straight out of the face, have the closed lips in front of them."""
    G = mh.base()[2]; t = v[np.unique(np.concatenate([G[f'helper-{x}-teeth'][:, :, 0].ravel() for x in ('upper', 'lower')]))]; t0, t1 = t.min(0), t.max(0); T = b[TRI]; c = T.mean(1); N = mh.vnormals(b, QUADS); near = (np.abs(c[:, 0]) < .06) & (c[:, 1] > t0[1] - .05) & (c[:, 1] < t1[1] + .05) & (c[:, 2] > t0[2] - .06); T = T[near]; out = np.zeros(NB)
    A, B, C = T[:, 0, :2], T[:, 1, :2], T[:, 2, :2]; area = (B[:, 0] - A[:, 0]) * (C[:, 1] - A[:, 1]) - (C[:, 0] - A[:, 0]) * (B[:, 1] - A[:, 1])
    for k in np.nonzero((np.abs(b[:, 0]) < t1[0] + .012) & (b[:, 1] > t0[1] - .008) & (b[:, 1] < t1[1] + .008) & (N[:, 2] > -.35) & (b[:, 2] > t0[2] - .06) & (b[:, 2] < t1[2] + .012))[0]:
        p = b[k, :2]; u = ((B[:, 0] - p[0]) * (C[:, 1] - p[1]) - (C[:, 0] - p[0]) * (B[:, 1] - p[1])) / np.where(np.abs(area) < 1e-12, 1e9, area); w = ((C[:, 0] - p[0]) * (A[:, 1] - p[1]) - (A[:, 0] - p[0]) * (C[:, 1] - p[1])) / np.where(np.abs(area) < 1e-12, 1e9, area)
        z = u * T[:, 0, 2] + w * T[:, 1, 2] + (1 - u - w) * T[:, 2, 2]; out[k] = ((u > 1e-4) & (w > 1e-4) & (u + w < 1 - 1e-4) & (z > b[k, 2] + .004)).any()
    return out

# ------------------------------------------------------------------ ink
def tattoo(kind, P, J, N, S):
    """Ink density 0..1. All invented: grids, waves, leaves and bands with no lettering and no borrowed cultural motifs."""
    a = np.zeros(len(P)); frac = lambda x: x - np.floor(x); line = lambda d, w: sm(w, w * .45, np.abs(d))
    if kind == 'geoSleeveLeft':
        sh, el, wr = J['uarmL'], J['farmL'], J['handL']; du, tu = seg(P, sh, el); df, tf = seg(P, el, wr); up = du < df; t = np.where(up, tu * .52, .52 + tf * .48); near = np.minimum(du, df) < .09
        ax = np.where(up[:, None], (el - sh) / np.linalg.norm(el - sh), (wr - el) / np.linalg.norm(wr - el)); r = P - np.where(up[:, None], sh, el); r = r - (r * ax).sum(1, keepdims=True) * ax; e1 = np.cross(ax, [0, 0, 1.]); e1 /= np.linalg.norm(e1, axis=1, keepdims=True); e2 = np.cross(ax, e1); th = np.arctan2((r * e2).sum(1), (r * e1).sum(1)) / (2 * np.pi) + .5
        arm = near & (P[:, 0] > sh[0] - .035); u, w = th * 8, t * 17; cu, cw = np.floor(u), np.floor(w); fu, fw = frac(u) - .5, frac(w) - .5; k = (cu * 7 + cw * 3) % 5; dia = np.abs(fu) + np.abs(fw)
        g = np.where(k < 2, line(dia - .42, .06), np.where(k < 3, sm(.34, .28, dia), np.where(k < 4, line(np.maximum(np.abs(fu), np.abs(fw)) - .32, .07), line(fu - fw, .08) * (np.abs(fu) < .45)))); bands = np.maximum(line(frac(t * 4.25) - .5, .035), 0)
        a = np.maximum(g * .85, bands) * arm * sm(.02, .07, t) * sm(.965, .93, t) * .92
    elif kind == 'chestBand':
        y0 = J['uarmL'][1] - .075; x = P[:, 0]; y = P[:, 1] - y0 + .05 * (np.abs(x) / .16) ** 2 * .3; f = (P[:, 2] > J['upper'][2] + .03) & (np.abs(x) < .155) & (N[:, 2] > .1); u = x / .031; fu = np.abs(frac(u) - .5)
        z = np.maximum(line(y - .019, .0022), line(y + .019, .0022)); tri = sm(.0012, .0, np.abs(y) - (.0135 - fu * .024)); inner = sm(.0012, 0, np.abs(y) - (.006 - fu * .024)); a = np.maximum(z, tri * (1 - inner)) * f * sm(.155, .148, np.abs(x))
    elif kind == 'backVine':
        f = P[:, 2] < J['upper'][2] + .05; y0, y1 = J['spine1'][1] + .03, J['neck'][1] + .02; t = (P[:, 1] - y0) / (y1 - y0); amp = .03 + .035 * t; cx = np.sin(t * 9.5) * amp + .02 * np.sin(t * 4 + 1); stem = line(P[:, 0] - cx, .0042 - .0015 * t)
        a = stem * (t > 0) * (t < 1)
        for i in range(17):
            tl = .05 + i * .055; c = np.array([np.sin(tl * 9.5) * (.03 + .035 * tl) + .02 * np.sin(tl * 4 + 1), y0 + tl * (y1 - y0)]); s = 1 if i % 2 else -1; an = s * (.75 + .25 * np.sin(i * 2.1)); L = .055 + .018 * np.sin(i * 1.7) + .02 * tl
            d = P[:, :2] - c; ux = d[:, 0] * np.cos(an) * 1 + d[:, 1] * np.sin(abs(an)); ux = d[:, 0] * s * np.cos(.6) + d[:, 1] * np.sin(.6); vx = -d[:, 0] * s * np.sin(.6) + d[:, 1] * np.cos(.6); q = ux / L; wid = .017 * np.sin(np.pi * np.clip(q, 0, 1)) ** .8 * (1 - .35 * q); ins = (q > 0) & (q < 1); edge = line(np.abs(vx) - wid, .0022) * ins; rib = line(vx, .0014) * ins; vein = line(frac(q * 7 + np.abs(vx) * 45) - .5, .13) * (np.abs(vx) < wid) * ins * .5; a = np.maximum.reduce([a, edge, rib, vein])
        a = a * f * .9
    elif kind == 'waveShoulderRight':
        c = J['uarmR'] + np.array([-.01, .02, 0]); q = P - c; r = np.linalg.norm(q, axis=1); el = J['farmR']; d, t = seg(P, J['uarmR'], el); th = np.arctan2(q[:, 2], -q[:, 0] * .6 + .8 * q[:, 1]); reg = (P[:, 0] < -.09) & (r < .19) & (t < .62)
        for i in range(6):
            R = .035 + i * .026; w = R + .008 * np.sin(th * 5 + i * 1.1) + .004 * np.sin(th * 11 + i); a = np.maximum(a, line(r - w, .0036 if i % 2 else .0062))
            cr = frac(th * 5 / (2 * np.pi) + i * .175) - .5; a = np.maximum(a, sm(.0035, .0, np.hypot(cr * 2 * np.pi * R / 5, r - w - .009) - .0042) * (i % 2 == 0))
        a = a * reg * sm(.19, .175, r) * .9
    elif kind == 'calfBands':
        for s in 'LR':
            d, t = seg(P, J['shin' + s], J['foot' + s]); near = d < .1
            for c_, w_ in ((.24, .02), (.30, .006), (.42, .006), (.46, .014)): a = np.maximum(a, sm(w_, w_ * .82, np.abs(t - c_)) * near)
            r = P - J['shin' + s]; th = np.arctan2(r[:, 0], r[:, 2]) * 9 / np.pi; a = np.maximum(a, sm(.05, 0, np.abs(t - .36) * 14 + np.abs(frac(th) - .5) - .52) * near)
        a *= .93
    return np.clip(a, 0, 1)

hands_feet = lambda P: interp(sum(W[:, ID[x]] for x in BONES if x.startswith(('hand', 'foot', 'toe')) or x[0] == 'f' and x[1].isdigit()))
AGE = {}
# ------------------------------------------------------------------ one fighter
def paint(sid, f, ao, v):
    B = META['bodies'][sid]; J = {n: np.array(B['joints'][i]) for i, n in enumerate(BONES)}; b = v[:NB]; n = mh.vnormals(b, QUADS); hi = np.array(B['hi']); A = landmarks(v, J); L = f['l'] if f else dict(skin=[.74, .56, .45], ethnicity=dict(african=.3, asian=.1, caucasian=.6), hair='short', hairColor=[.12, .1, .09], beard='none', tattoo='none', age=46); ph = f['p'] if f else dict(muscle=.4, fat=.4)
    P = interp(b); N = interp(n); N /= np.linalg.norm(N, axis=1, keepdims=True); w = lambda *ns: interp(sum(W[:, ID[x]] for x in ns)); base = np.array(L['skin']); base = base * (1 - .15 * np.clip((base.mean() - .45) / .3, 0, 1)); dark = 1 - base.mean();  # pale skin gives back about 0.6 of red light, not 0.8: brighter than that it burns out under the rig
    seed = sum(map(ord, sid)) % 97
    lum = base.mean(); pale = np.clip((lum - .45) / .3, 0, 1); red = np.zeros(len(P)); val = np.ones(len(P)); head = w('head', 'jaw', 'eyeL', 'eyeR'); body = 1 - head
    AGE[sid] = L.get('age', 30); relief(sid, P, N, J, b, n, ph, w, body)
    if '--relief' in sys.argv: return
    # large and small mottling
    val *= 1 + .10 * (fbm(P, 14, 4, seed) - .5) + .05 * (fbm(P, 90, 3, seed + 5) - .5); red += .3 * (fbm(P, 22, 4, seed + 9) - .5)
    red += interp(CHEEK) * .14 + interp(NOSE) * .28 + interp(EAR) * .2; val *= 1 - .05 * interp(NOSE)
    hands = w(*[x for x in BONES if x.startswith('hand') or x[0] == 'f' and x[1].isdigit()]); feet = w('footL', 'footR', 'toeL', 'toeR'); red += .35 * hands + .35 * feet
    for j, r, k in [('shinL', .075, .45), ('shinR', .075, .45), ('farmL', .055, .5), ('farmR', .055, .5), ('toeL', .05, .25), ('toeR', .05, .25)]:
        c = J[j] + ([0, 0, .05] if 'shin' in j else [0, 0, -.03] if 'farm' in j else [0, 0, 0]); g = np.exp(-((P - c) ** 2).sum(1) / r ** 2); red += k * g; val *= 1 - (.10 + .12 * dark) * g
    sun = w('farmTL', 'farmTR', 'farmL', 'farmR') * .5 + head * .7; val *= 1 - .07 * sun * pale  # forearms and face have seen more sun
    # muscle definition: ridges catch light, the grooves between them do not. Leaner men are cut deeper.
    q = QUADS; e = np.concatenate([q[:, [i, (i + 1) % 4]] for i in range(4)]); e = np.concatenate([e, e[:, ::-1]]); cnt = np.bincount(e[:, 0], minlength=NB); sv = b.copy()
    for _ in range(14): acc = np.zeros_like(sv); np.add.at(acc, e[:, 0], sv[e[:, 1]]); sv = .5 * sv + .5 * acc / cnt[:, None]
    ridge = np.clip(((b - sv) * n).sum(1) / .0032, -1, 1); cut = .28 * (.20 - .22 * ph['fat']) * body * (1 - hands_feet(P)); val *= 1 + interp(ridge) * np.where(interp(ridge) < 0, cut * 1.25, cut * .55)
    # crevices are darker and redder
    cav = interp(ao); val *= 1 - .10 * (1 - np.clip(cav * 1.25, 0, 1)); red += .16 * (1 - np.clip(cav * 1.2, 0, 1))
    # palms and soles: paler, most visibly on dark skin
    palmN = np.zeros(NB)
    for s in 'LR': o = np.array(B['anchors']['hand' + s][1:]); o /= np.linalg.norm(o); palmN += np.clip(n @ o - .15, 0, 1) * sum(W[:, ID[x]] for x in BONES if x.endswith(s) and (x.startswith('hand') or x[0] == 'f' and x[1].isdigit()))
    sole = np.clip(-n[:, 1] - .3, 0, 1) * (W[:, ID['footL']] + W[:, ID['footR']] + W[:, ID['toeL']] + W[:, ID['toeR']]); pale_m = np.clip(interp(palmN + sole) * 1.6, 0, 1)
    col = base[None] * val[:, None]; tint = np.array([1.05, .86, .84]) if pale > .3 else np.array([1.04, .92, .90]); col = col * (1 + (tint - 1) * np.clip(red, -.4, 1.4)[:, None])
    pl = np.array([.80, .58, .50]) if dark > .5 else base * [1.04, .97, .95]; col = col * (1 - .62 * pale_m[:, None]) + pl * .62 * pale_m[:, None] * (.92 + .16 * fbm(P, 60, 3, 3))[:, None]
    # freckles, moles
    if pale > .5:
        fr = sm(.70, .80, noise(P, 900, seed)) * .7 * fbm(P, 30, 3, 8) * (head * .7 + w('uarmL', 'uarmR', 'deltL', 'deltR', 'clavL', 'clavR', 'upper') * .45) * (1.3 if sid in ('varnhagen', 'achterberg') else .4); col *= 1 - fr[:, None] * [.18, .30, .38]
    rng = np.random.default_rng(seed); vi = rng.choice(np.nonzero(W[:, ID['head']] + W[:, ID['jaw']] < .5)[0], 26); tree = cKDTree(P)
    for i in list(vi) + list(rng.choice(np.nonzero((W[:, ID['head']] > .9) & (n[:, 2] > .3))[0], 2)):
        r = rng.uniform(.0009, .0021); q = tree.query_ball_point(b[i], r * 1.6)
        if q: d = np.linalg.norm(P[q] - b[i], axis=1); k = sm(r * 1.5, r * .6, d)[:, None] * .75; col[q] = col[q] * (1 - k) + base * [.42, .33, .30] * k
    # veins: ridged noise along forearms, biceps, feet; stronger on lean, muscular men
    vein = sm(.055, .0, np.abs(fbm(P * [1, .55, 1], 24, 2, 40 + seed) - .5)) * (w('farmL', 'farmR', 'farmTL', 'farmTR') + .6 * w('uarmTL', 'uarmTR') + .5 * feet + .5 * hands) * np.clip(1.3 * ph['muscle'] - 1.6 * ph['fat'], .1, 1); col *= 1 - vein[:, None] * np.array([.10, .055, .02]) * (1 if pale > .3 else .6)
    # nipples and navel sit at fixed places in the shared UV layout
    U = np.stack([XS + .5, YS + .5], 1) / SIZE
    for cx in (.3255, .4365):
        d = np.linalg.norm(U - [cx, .3005], axis=1); k = sm(.0165, .008, d + .003 * (noise(P, 500, 2) - .5)); col = col * (1 - .7 * k[:, None]) + base * ([.80, .58, .52] if pale > .3 else [.56, .48, .47]) * .7 * k[:, None]
    # lips
    lip = sm(.22, .62, interp(LIP)) * sm(-.35, .1, N[:, 2]); lipc = base * ([.86, .60, .58] if pale > .3 else [.80, .62, .62]); col = col * (1 - .78 * lip[:, None]) + lipc * (.9 + .2 * noise(P * [3, 1, 1], 260, 5))[:, None] * .78 * lip[:, None]
    # tired skin under the eyes, reddish lid margins
    bag = interp(BAG) * head; col *= 1 - (.10 + .004 * (L['age'] - 25)) * bag[:, None] * [.7, 1.0, .85]
    for s in 'LR': d = np.linalg.norm(P - np.array(J['eye' + s]), axis=1); r = B['eye'][s]['r']; k = sm(r * 1.32, r * 1.02, d); col = col * (1 - .45 * k[:, None]) + base * [.72, .46, .43] * .45 * k[:, None]
    # nails
    for s in 'LR':
        o = np.array(B['anchors']['hand' + s][1:]); o /= np.linalg.norm(o)
        for fi in range(1, 6):
            j3, j2 = J[f'f{fi}3{s}'], J[f'f{fi}2{s}']; ax = (j3 - j2) / np.linalg.norm(j3 - j2); c = j3 + ax * .016 - o * (.0065 if fi > 1 else .007); d = P - c; al = d @ ax; la = np.linalg.norm(np.cross(d, ax), axis=1); k = sm(.0062, .005, la) * sm(.0085, .007, np.abs(al)) * (N @ o < -.25); col = col * (1 - .6 * k[:, None]) + (base * .5 + [.45, .36, .33]) * .6 * k[:, None]
    # ------------- hair painted on the skin: brows, stubble, scalp shadow, body hair
    hc = np.array(L['hairColor']); ex, ey, ez = np.abs(J['eyeL'][0]), J['eyeL'][1], J['eyeL'][2]; X, Y = np.abs(P[:, 0]), P[:, 1]; r = B['eye']['L']['r']; 
    brow, _ = brow_shape(sid, P, J, B, L); brow = brow * head * np.clip(.35 + .9 * noise(np.stack([P[:, 0] * np.sign(P[:, 0]) * .8 - Y * 1.1, Y * .35, P[:, 2] * .3], 1), 1500, 3), 0, 1)  # the shade under the brow: the hairs themselves are geometry
    hair_c = np.minimum(hc * .75, base * .8); col = col * (1 - .66 * brow[:, None]) + (hair_c * .7 + base * .16) * .66 * brow[:, None]
    follicle = np.clip(1.5 * sm(.52, .8, noise(P, 1150, 7)) + .22, 0, 1); br = beard_region(P, J, hi, A)[L['beard'] if L['beard'] != 'none' else 'stubble']; br = np.clip(br * (1.12 - .5 * fbm(P, 60, 3, 21)) * head, 0, 1)
    k = {'none': .16, 'stubble': .55, 'goatee': .86, 'full': .84, 'moustache': .82}[L['beard']] * br ** 1.25 * (follicle * .6 + .4); shadow = base * [.62, .60, .62] * .55 + hc * .45; col = col * (1 - k[:, None]) + shadow * k[:, None]
    if L['beard'] in ('goatee',): s2 = beard_region(P, J, hi, A)['stubble'] * head * .22 * follicle; col = col * (1 - s2[:, None]) + shadow * s2[:, None]
    den = coverage(P, J, hi, L['hair']) * w('head', 'neck') * (1 - earzone(P, J, hi)); fade = 1; grain = np.clip(.5 + 1.3 * (noise(P, 1150, 7) - .5) + .5 * (fbm(P, 300, 2, 34) - .5), 0, 1); shade_ = np.clip(den ** 1.2 * 1.1 - .7 * grain * (1 - den), 0, 1)  # at the edge single hairs, then a tone
    if L['hair'] == 'cornrows': rw = np.abs((rows(P, J, hi)[0] + .5) % 1 - .5) * 2; shade_ *= .22 + .78 * sm(.86, .62, rw)
    amt = dict(bald=.22, buzz=.86, short=.9, curly=.95, cornrows=.62, topknot=.93, mohawk=.72, **{'long-tied': .93}).get(L['hair'], .9); k = shade_ * amt * (.8 + .2 * follicle); col = col * (1 - k[:, None]) + (hc * .8 + base * [.12, .11, .11]) * k[:, None]
    chest = np.exp(-(((P - np.array([0, J['uarmL'][1] - .09, J['upper'][2] + .16])) / [.10, .09, .09]) ** 2).sum(1)); low = np.exp(-(((P - np.array([0, J['spine2'][1] - .02, J['spine2'][2] + .16])) / [.022, .10, .06]) ** 2).sum(1)); legs = w('shinL', 'shinR') * .8 + w('thighL', 'thighR') * .35 + w('farmTL', 'farmTR', 'farmL', 'farmR') * .5
    hairy = {'kobakhia': 1.0, 'vaskelis': .55, 'quintanal': .6, 'achterberg': .3, 'referee': .3}.get(sid, .12); strands = .35 + .65 * sm(.55, .8, noise(P * [1, .35, 1], 1100, 13)); k = np.clip(hairy * strands * (chest + low + legs * .4) * .30, 0, .30); col = col * (1 - k[:, None]) + hair_c * k[:, None]
    # ------------- ink sits under the top layer of skin, so it is never pure black
    ink = tattoo(L['tattoo'], P, J, N, SIZE) * (.86 + .14 * fbm(P, 200, 2, 4)); inkc = np.array([.10, .125, .15]) * (.6 + .5 * lum); col = col * (1 - ink[:, None]) + (inkc * .82 + col * .18) * ink[:, None]
    # inside the mouth it is dark and wet, or an open mouth shows cheek-coloured walls
    cavity = interp(inner_mouth(v, b)); col = col * (1 - cavity[:, None]) + np.array([.075, .02, .02]) * cavity[:, None]; cav = cav * (1 - cavity)
    col = np.clip(col, .012, .98)
    oil = np.clip(.40 + .42 * interp(NOSE) + .36 * head * sm(ey + .02, ey + .05, Y) + .10 * interp(CHEEK) + .20 * w('deltL', 'deltR') + .10 * w('upper') - .25 * pale_m + .35 * lip + .16 * (fbm(P, 40, 3, 70) - .5) - .2 * ink, 0, 1); hairm = np.clip(np.maximum(den * (L['hair'] != 'bald'), br * {'none': 0, 'stubble': .4}.get(L['beard'], .85)) + brow * .8, 0, 1)
    os.makedirs(OUT, exist_ok=True); im = image(col); Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/{sid}_a.webp', quality=82 if f else 70, method=6)
    m = image(np.stack([np.clip(cav * 1.15, 0, 1), oil, hairm], 1)); m = np.stack([gaussian_filter(m[..., i], .8) for i in range(3)], -1); Image.fromarray((np.clip(m, 0, 1) * 255 + .5).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS).save(f'{OUT}/{sid}_m.webp', quality=78, method=6)
    print(sid, [os.path.getsize(f'{OUT}/{sid}_{x}.webp') // 1024 for x in 'amn'], 'KB')

def relief(sid, P, N, J, b, n, ph, w, body):
    """Anatomy the mesh is too coarse to carry, as slopes along the texture axes: <id>_n.webp (R du, G dv, B groove depth).
    Starts from the mesh's own ridges, exaggerated, then adds what a lean trained man shows: linea alba and abdominal rows, serratus
    fingers, pectoral and deltoid borders, the spinal gutter, quadriceps. Everything fades with body fat."""
    lean = np.clip(1.25 - 2.2 * ph['fat'], .12, 1) * (.55 + .5 * ph['muscle']); q = QUADS; e = np.concatenate([q[:, [i, (i + 1) % 4]] for i in range(4)]); e = np.concatenate([e, e[:, ::-1]]); cnt = np.bincount(e[:, 0], minlength=NB); H = np.zeros(NB); sv = b.copy(); done = 0
    for it, k in ((4, .7), (14, .55), (34, .22)):
        while done < it: acc = np.zeros_like(sv); np.add.at(acc, e[:, 0], sv[e[:, 1]]); sv = .5 * sv + .5 * acc / cnt[:, None]; done += 1
        H += np.clip(((b - sv) * n).sum(1), -.006, .006) * k
    h = interp(H) * body * (1 - .8 * hands_feet(P)) * (.6 + .6 * lean); G = np.zeros(len(P)); X, Y, Z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; k = b[:, 1].max() / 1.8; line = lambda d, s: np.exp(-(d / s) ** 2)
    front = np.clip(N[:, 2] * 1.6 - .2, 0, 1) * w('spine1', 'spine2', 'spine3', 'chest', 'hips'); y0, y1 = J['spine1'][1] + .035 * k, J['chest'][1] + .055 * k; ab = sm(y0 - .06 * k, y0, Y) * sm(y1 + .03 * k, y1 - .01, Y) * front
    G += ab * (1.0 * line(P[:, 0], .0055 * k) + .75 * line(X - (.060 + .012 * (Y - y0) / (y1 - y0)) * k, .010 * k))
    for i, t in enumerate((.30, .58, .84)): G += ab * .8 * line(Y - (y0 + (y1 - y0) * t) - .10 * X * (1 if i else .3), .0055 * k) * sm(.066 * k, .052 * k, X) * sm(.0, .008, X)
    side = w('chest', 'spine3', 'upper') * np.clip(np.abs(N[:, 0]) * 1.5 - .3, 0, 1) * sm(J['upper'][2] - .02, J['upper'][2] + .05, Z); u = (Y - J['chest'][1]) / (.034 * k) + (Z - J['upper'][2]) * 14; G += .55 * side * sm(-.5, .3, u) * sm(4.4, 3.4, u) * np.clip(np.cos(u * 2 * np.pi) - .1, 0, 1)
    pec = J['chest'][1] + .115 * k; G += .8 * w('chest', 'upper') * np.clip(N[:, 2] * 2, 0, 1) * line(Y - pec + .35 * np.clip(X - .10 * k, -.1, .02), .009 * k) * sm(.155 * k, .12 * k, X) * sm(.0, .03, X); G += .6 * w('chest', 'upper') * np.clip(N[:, 2] * 2, 0, 1) * line(P[:, 0], .007 * k) * sm(pec - .02, pec + .02, Y)
    G += .30 * w('spine1', 'spine2', 'spine3', 'chest', 'upper') * np.clip(-N[:, 2] * 2, 0, 1) * line(P[:, 0], .010 * k)
    for s in 'LR':
        sg = 1 if s == 'L' else -1; a, c = J['uarm' + s], J['farm' + s]; ax = (c - a) / np.linalg.norm(c - a); q_ = P - a; t = q_ @ ax / np.linalg.norm(c - a); r = q_ - (q_ @ ax)[:, None] * ax; lat = r @ np.cross(ax, [0, 0, 1]) * sg; arm = w('uarm' + s, 'uarmT' + s, 'delt' + s); G += arm * (.7 * line(t - .46 - .9 * np.abs(lat), .035) * sm(.05, .3, t) + .7 * line(r[:, 2], .006 * k) * sm(.42, .55, t) * sm(.98, .85, t))
        a, c = J['thigh' + s], J['shin' + s]; t = (a[1] - Y) / (a[1] - c[1]); cx = a[0] + (c[0] - a[0]) * t; dx = (P[:, 0] - cx) * sg; th = w('thigh' + s) * np.clip(N[:, 2] * 1.6, 0, 1); G += th * .6 * (line(dx - .028 * k + .03 * t, .007 * k) * sm(.35, .6, t) + line(dx + .030 * k - .02 * t, .007 * k) * sm(.45, .7, t)) * sm(1.0, .92, t); calf = w('shin' + s) * np.clip(-N[:, 2] * 1.8, 0, 1); tc = (c[1] - Y) / (c[1] - J['foot' + s][1]); G += calf * .7 * (line(P[:, 0] - (c[0] + (J['foot' + s][0] - c[0]) * tc), .006 * k) * sm(.5, .3, tc) + line(tc - .46 - 3 * np.abs(P[:, 0] - c[0]) ** 1.2, .03))
    # veins stand out on the arms of lean men; lines settle in the forehead and beside the mouth with the years
    seed = sum(map(ord, sid)) % 97; V = sm(.050, .0, np.abs(fbm(P * [1, .5, 1], 22, 2, 40 + seed) - .5)) * (w('farmL', 'farmR', 'farmTL', 'farmTR') + .55 * w('uarmTL', 'uarmTR', 'uarmL', 'uarmR') + .5 * hands_feet(P) + .25 * w('shinL', 'shinR')) * np.clip(1.4 * ph['muscle'] - 1.7 * ph['fat'], .05, 1)
    years = np.clip((AGE.get(sid, 30) - 24) / 14, .15, 1.2); eye = J['eyeL']; hd = w('head') * np.clip(N[:, 2] * 1.5, 0, 1); up = Y - eye[1]; wav = up + .004 * np.sin(P[:, 0] * 55 + seed) + .10 * X ** 1.5
    F = hd * years * (sum(line(wav - q, .0011) for q in (.040, .050, .061)) * sm(.050, .030, X) * (.5 + .7 * noise(P, 90, 4)) + .8 * line(X - .006 - .1 * np.clip(up - .022, 0, 1), .0010) * sm(.014, .019, up) * sm(.034, .027, up)) + hd * years * .7 * sum(line((up + .001) - q - .35 * (X - eye[0] - .017), .0008) for q in (-.004, .002, .008)) * sm(eye[0] + .016, eye[0] + .019, X) * sm(eye[0] + .034, eye[0] + .024, X)
    G = np.clip(G, 0, 1.4) * lean * body; T = 1024; hi = gaussian_filter(image(h), 9) * .80 - .0012 * gaussian_filter(image(G), 3.6) + .00055 * gaussian_filter(image(V), 1.6) - .00042 * gaussian_filter(image(F), 1.5); gi = gaussian_filter(image(G), 2.0)
    A3 = b[TRI]; ar3 = np.linalg.norm(np.cross(A3[:, 1] - A3[:, 0], A3[:, 2] - A3[:, 0]), axis=1); U3 = UV[TUV]; d1, d2 = U3[:, 1] - U3[:, 0], U3[:, 2] - U3[:, 0]; arU = np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]); per = np.sqrt(np.maximum(arU, 1e-12) / np.maximum(ar3, 1e-12)); vs = np.zeros(NB); vc = np.zeros(NB); np.add.at(vs, TRI.ravel(), np.repeat(per, 3)); np.add.at(vc, TRI.ravel(), 1); uvm = gaussian_filter(image(interp(vs / np.maximum(vc, 1))), 4)
    gx = (np.roll(hi, -1, 1) - np.roll(hi, 1, 1)) * .5 * SIZE * uvm; gy = (np.roll(hi, -1, 0) - np.roll(hi, 1, 0)) * .5 * SIZE * uvm; m = np.zeros((SIZE, SIZE), np.float32); m[YS, XS] = 1; m = np.clip(gaussian_filter(m, 3) * 2 - 1, 0, 1)
    o = np.stack([np.clip(-gx * m * .8, -.5, .5) + .5, np.clip(-gy * m * .8, -.5, .5) + .5, np.clip(gi, 0, 1)], -1); Image.fromarray((np.clip(o, 0, 1) * 255 + .5).astype(np.uint8)).resize((T, T), Image.LANCZOS).save(f'{OUT}/{sid}_n.webp', quality=90, method=6)

def detail():
    """Tiling pore/crease normal map: many small pits joined by a faint net of creases."""
    S = 512; r = np.random.default_rng(5); pts = r.random((5200, 2)) * S; g = np.stack(np.meshgrid(np.arange(S), np.arange(S)), -1).reshape(-1, 2) + .5; T = np.concatenate([pts + [a * S, b * S] for a in (-1, 0, 1) for b in (-1, 0, 1)]); d, _ = cKDTree(T).query(g, 2)
    h = np.clip((d[:, 1] - d[:, 0]) / 3.2, 0, 1).reshape(S, S) * .8 - .75 * np.exp(-(d[:, 0].reshape(S, S) / 1.15) ** 2); h = gaussian_filter(h, .7, mode='wrap') + .5 * gaussian_filter(r.random((S, S)), 3, mode='wrap')
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .5; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .5; k = 1.5; n = np.stack([-gx * k, -gy * k, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True); hh = (h - h.min()) / np.ptp(h)
    Image.fromarray(np.stack([(n[..., 0] * .5 + .5) * 255, (n[..., 1] * .5 + .5) * 255, hh * 255], -1).astype(np.uint8)).save(f'{OUT}/detail_n.webp', quality=88, method=6)

def main():
    R = roster(); ids = [x for x in sys.argv[1:] if x[0] != '-'] or list(META['bodies']); exe = '/tmp/headkicked_ao'; os.path.exists(exe) or subprocess.run(['g++', '-O3', '-o', exe, f'{HERE}/ao.cpp'], check=True); os.makedirs(OUT, exist_ok=True)
    for sid in ids:
        v = np.load(f'{TMP}/headkicked_{sid}.npy'); b = v[:NB]; n = mh.vnormals(b, QUADS); T = f'/tmp/ao_{sid}_'; b.astype(np.float32).tofile(T + 'v'); n.astype(np.float32).tofile(T + 'n'); TRI.astype(np.uint32).tofile(T + 't'); subprocess.run([exe, T + 'v', T + 'n', T + 't', T + 'o', '160', '.35'], check=True)
        paint(sid, R.get(sid), np.fromfile(T + 'o', np.float32), v)
    detail()
if __name__ == '__main__': main()
