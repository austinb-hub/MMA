"""Stage 3: paint the skin. Everything is evaluated per texel in bind-pose space (3D noise, landmarks), so there are no UV seams.
Writes per fighter: <id>_a.webp (albedo), <id>_m.webp (R ambient occlusion, G oiliness, B hair/stubble density), and shared detail_n.webp.
usage: python3 tools/assets/skins.py   (the pore tile, public/assets/skin/detail_n.webp; the rest is used by creator.py)"""
import functools, json, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh, muscles
HERE = os.path.dirname(os.path.abspath(__file__)); TMP = os.environ.get('HEADKICKED_TMP', '/tmp')
ROOT = os.path.abspath(f'{HERE}/../..'); OUT = f'{ROOT}/public/assets/skin'; NB = 13380; SIZE = 2048
SH = np.load(f'{TMP}/headkicked_shared.npz'); META = json.load(open(f'{ROOT}/public/assets/bodies/bodies.json')); BONES = [b['name'] for b in META['bones']]; ID = {n: i for i, n in enumerate(BONES)}
W = SH['W'][:NB]; QUADS = SH['quads'][:, :, 0]; INV = SH['inv']; UV = SH['uv']; TRI = np.concatenate([QUADS[:, [0, 1, 2]], QUADS[:, [0, 2, 3]]]); TUV = np.concatenate([INV[:, [0, 1, 2]], INV[:, [0, 2, 3]]])

# ------------------------------------------------------------------ texel lookup, shared by everybody
def texels(S):
    idm = Image.new('RGB', (S, S), (255, 255, 255)); d = ImageDraw.Draw(idm); p = UV * S - .5
    for i, t in enumerate(TUV): d.polygon([tuple(p[k]) for k in t], fill=(i & 255, i >> 8 & 255, i >> 16), outline=(i & 255, i >> 8 & 255, i >> 16))
    a = np.asarray(idm).astype(int); tid = a[..., 0] | a[..., 1] << 8 | a[..., 2] << 16; ys, xs = np.nonzero(tid < len(TRI)); t = tid[ys, xs]
    A, B, C = (p[TUV[t, k]] for k in range(3)); P = np.stack([xs, ys], 1).astype(float)
    v0, v1, v2 = B - A, C - A, P - A; den = v0[:, 0] * v1[:, 1] - v1[:, 0] * v0[:, 1]; den[np.abs(den) < 1e-9] = 1e-9
    b = (v2[:, 0] * v1[:, 1] - v1[:, 0] * v2[:, 1]) / den; c = (v0[:, 0] * v2[:, 1] - v2[:, 0] * v0[:, 1]) / den; w = np.clip(np.stack([1 - b - c, b, c], 1), 0, 1); w /= w.sum(1, keepdims=True)
    return ys, xs, TRI[t], w.astype(np.float32), t
YS, XS, TV, TW, texel_tri = texels(SIZE)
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
    line = _hairline(recess)(np.clip(az, 0, 3.15)); wob = (.12 * (fbm(P, 30, 3, 51) - .5) + .34 * (fbm(P, 170, 3, 52) - .5))
    return el - line - wob, az, el
@functools.lru_cache(None)
def _hairline(recess): return PchipInterpolator([0, .30, .56, .74, .88, .98, 1.06, 1.14, 1.22, 1.30, 1.38, 1.62, 1.80, 2.15, 2.7, 3.15], [.36, .39 + recess * .8, .42 + recess, .38 + recess * .8, .24 + recess * .3, .08, -.06, -.17, -.30, -.40, -.12, -.12, -.36, -.54, -.62, -.60])
HAIRCUT = {  # how the sides are cut: share of full density at three heights (elevation -.45, 0, .45) and width of the hairline's own fade, radians
 'short': ((.0, .42, 1), .38), 'buzz': ((.0, .40, .92), .42), 'mohawk': ((.0, .25, .42), .26), 'curly': ((.15, .75, 1), .36), 'cornrows': ((.6, 1, 1), .24), 'topknot': ((.05, .60, 1), .36), 'long-tied': ((.15, .80, 1), .32), 'bald': ((0, .3, .4), .3)}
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

def ruddy(P, J, w):
    """Where blood lies close under the skin: knuckles, the breastbone, the tops of the shoulders, the neck."""
    r = .16 * np.exp(-(((P - [0, J['uarmL'][1] - .06, J['upper'][2] + .16]) / [.075, .10, .10]) ** 2).sum(1)) + .16 * w('neck') + .10 * w('deltL', 'deltR')
    for s in 'LR':
        for f_ in range(1, 6):
            for k in (1, 2, 3): r += (.60, .42, .25)[k - 1] * np.exp(-((P - J[f'f{f_}{k}{s}']) ** 2).sum(1) / (.012 if k == 1 else .009) ** 2)
    return r
def sheen(P):
    """Oil lies on skin in patches and streaks, never as a coat: that is what breaks a highlight up from any distance."""
    return .95 * (fbm(P, 12, 3, 60) - .5) + 1.0 * (fbm(P, 36, 3, 70) - .5) + .6 * (fbm(P * [1.6, .7, 1.6], 120, 2, 75) - .5)
hands_feet = lambda P: interp(sum(W[:, ID[x]] for x in BONES if x.startswith(('hand', 'foot', 'toe')) or x[0] == 'f' and x[1].isdigit()))
AGE = {}
# ------------------------------------------------------------------ one fighter

def relief(sid, P, N, J, b, n, ph, w, body):
    """Anatomy the mesh is too coarse to carry, as slopes along the texture axes: <id>_n.webp (R du, G dv, B groove depth).
    Starts from the mesh's own ridges, exaggerated, then adds what a lean trained man shows: linea alba and abdominal rows, serratus
    fingers, pectoral and deltoid borders, the spinal gutter, quadriceps. Everything fades with body fat."""
    lean = np.clip(1.25 - 2.2 * ph['fat'], .12, 1) * (.55 + .5 * ph['muscle']); q = QUADS; e = np.concatenate([q[:, [i, (i + 1) % 4]] for i in range(4)]); e = np.concatenate([e, e[:, ::-1]]); cnt = np.bincount(e[:, 0], minlength=NB); H = np.zeros(NB); sv = b.copy(); done = 0
    for it, k in ((4, .7), (14, .55), (34, .22)):
        while done < it: acc = np.zeros_like(sv); np.add.at(acc, e[:, 0], sv[e[:, 1]]); sv = .5 * sv + .5 * acc / cnt[:, None]; done += 1
        H += np.clip(((b - sv) * n).sum(1), -.006, .006) * k
    h = interp(H) * body * (1 - .8 * hands_feet(P)) * (.6 + .6 * lean); X, Y = np.abs(P[:, 0]), P[:, 1]; line = lambda d, s: np.exp(-(d / s) ** 2)
    # the bellies themselves (muscles.py); G is how deep a point lies between them
    M = muscles.bellies(P, N, J, b, TRI, b.max(0), w) * body * (1 - .8 * hands_feet(P)); mi = gaussian_filter(image(M), 2.2); G = np.clip((gaussian_filter(mi, 13) - mi)[YS, XS] / .0016, 0, 1.4)
    # veins stand out on the arms of lean men; lines settle in the forehead and beside the mouth with the years
    seed = sum(map(ord, sid)) % 97; V = sm(.050, .0, np.abs(fbm(P * [1, .5, 1], 22, 2, 40 + seed) - .5)) * (w('farmL', 'farmR', 'farmTL', 'farmTR') + .55 * w('uarmTL', 'uarmTR', 'uarmL', 'uarmR') + .5 * hands_feet(P) + .25 * w('shinL', 'shinR')) * np.clip(1.4 * ph['muscle'] - 1.7 * ph['fat'], .05, 1)
    years = np.clip((AGE.get(sid, 30) - 24) / 14, .15, 1.2); eye = J['eyeL']; hd = w('head') * np.clip(N[:, 2] * 1.5, 0, 1); up = Y - eye[1]; wav = up + .004 * np.sin(P[:, 0] * 55 + seed) + .10 * X ** 1.5
    F = hd * years * (sum(line(wav - q, .0011) for q in (.040, .050, .061)) * sm(.050, .030, X) * (.5 + .7 * noise(P, 90, 4)) + .8 * line(X - .006 - .1 * np.clip(up - .022, 0, 1), .0010) * sm(.014, .019, up) * sm(.034, .027, up)) + hd * years * .7 * sum(line((up + .001) - q - .35 * (X - eye[0] - .017), .0008) for q in (-.004, .002, .008)) * sm(eye[0] + .016, eye[0] + .019, X) * sm(eye[0] + .034, eye[0] + .024, X)
    G = np.clip(G, 0, 1.4) * lean * body; T = 1024; hi = gaussian_filter(image(h), 9) * .60 + gaussian_filter(image(M * lean), 3.4) * .85 + .00075 * gaussian_filter(image(V), 1.6) - .00042 * gaussian_filter(image(F), 1.5); gi = gaussian_filter(image(G), 2.0)
    A3 = b[TRI]; ar3 = np.linalg.norm(np.cross(A3[:, 1] - A3[:, 0], A3[:, 2] - A3[:, 0]), axis=1); U3 = UV[TUV]; d1, d2 = U3[:, 1] - U3[:, 0], U3[:, 2] - U3[:, 0]; arU = np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]); per = np.sqrt(np.maximum(arU, 1e-12) / np.maximum(ar3, 1e-12)); vs = np.zeros(NB); vc = np.zeros(NB); np.add.at(vs, TRI.ravel(), np.repeat(per, 3)); np.add.at(vc, TRI.ravel(), 1); uvm = gaussian_filter(image(interp(vs / np.maximum(vc, 1))), 4)
    gx = (np.roll(hi, -1, 1) - np.roll(hi, 1, 1)) * .5 * SIZE * uvm; gy = (np.roll(hi, -1, 0) - np.roll(hi, 1, 0)) * .5 * SIZE * uvm; m = np.zeros((SIZE, SIZE), np.float32); m[YS, XS] = 1; m = np.clip(gaussian_filter(m, 3) * 2 - 1, 0, 1)
    o = np.stack([np.clip(-gx * m * .8, -.5, .5) + .5, np.clip(-gy * m * .8, -.5, .5) + .5, np.clip(gi, 0, 1)], -1); Image.fromarray((np.clip(o, 0, 1) * 255 + .5).astype(np.uint8)).resize((T, T), Image.LANCZOS).save(f'{OUT}/{sid}_n.webp', quality=90, method=6); return G

def detail():
    """Tiling pore/crease normal map: many small pits joined by a faint net of creases."""
    S = 512; r = np.random.default_rng(5); pts = r.random((5200, 2)) * S; g = np.stack(np.meshgrid(np.arange(S), np.arange(S)), -1).reshape(-1, 2) + .5; T = np.concatenate([pts + [a * S, b * S] for a in (-1, 0, 1) for b in (-1, 0, 1)]); d, _ = cKDTree(T).query(g, 2)
    h = np.clip((d[:, 1] - d[:, 0]) / 3.2, 0, 1).reshape(S, S) * .8 - .75 * np.exp(-(d[:, 0].reshape(S, S) / 1.15) ** 2); h = gaussian_filter(h, .7, mode='wrap') + .5 * gaussian_filter(r.random((S, S)), 3, mode='wrap')
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .5; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .5; k = 1.5; n = np.stack([-gx * k, -gy * k, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True); hh = (h - h.min()) / np.ptp(h)
    Image.fromarray(np.stack([(n[..., 0] * .5 + .5) * 255, (n[..., 1] * .5 + .5) * 255, hh * 255], -1).astype(np.uint8)).save(f'{OUT}/detail_n.webp', quality=88, method=6)

if __name__ == '__main__': detail()
