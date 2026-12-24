"""Stage 6: everything the character creator needs to build a man in the browser, from the same morphs and the same shaping as
the eight (bodies.py): one base body and, per control, how every skin vertex and every joint moves.
usage: HEADKICKED_TMP=dir python3 tools/assets/creator.py [shape|kit|skin ...]   after bodies.py; writes public/assets/creator
Lengths are metres on a man of 1.80 m; the game scales him to his height (src/render/body/shape.ts)."""
import functools, json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh
import bodies as B, mmanager as MM
from bodies import ID, NB, NAMES, ROOT, TMP, WEIGHTS
from shapes import SHAPES
if TMP == '/tmp': raise SystemExit('set HEADKICKED_TMP to a directory of your own and run bodies.py first: what lies in /tmp may be from older shapes')
OUT = f'{ROOT}/public/assets/creator'
D, UD, IO, BF = ('decr', 'incr'), ('down', 'up'), ('in', 'out'), ('backward', 'forward')

def two(stem, suf=D, k=1.): return [(f'{stem}-{suf[1]}', k)], [(f'{stem}-{suf[0]}', k)]
def lr(folder, stem, suf=D, k=1.): return [(f'{folder}/{s}-{stem}-{suf[1]}', k) for s in 'lr'], [(f'{folder}/{s}-{stem}-{suf[0]}', k) for s in 'lr']
def mix(*parts): return sum((p for p, _ in parts), []), sum((n for _, n in parts), [])
def one(*t): return [(n, k) for n, k in t], None
# control -> (targets at +100, targets at -100). Full travel is a little more than anything the eight have.
BODY = {
 'shoulders': mix(two('measure/measure-shoulder-dist', k=.75), two('torso/torso-vshape', k=.8), lr('armslegs', 'upperarm-shoulder-muscle', k=.7)),
 'chest': mix(two('torso/torso-muscle-pectoral'), two('torso/torso-scale-depth', k=.35), two('measure/measure-bust-circ', k=.35)),
 'back': mix(two('torso/torso-muscle-dorsi', k=1.1)), 'waist': mix(two('measure/measure-waist-circ', k=.8), two('stomach/stomach-tone', ('incr', 'decr'), .6)),
 'belly': one(('stomach/stomach-pregnant-incr', .45), ('stomach/stomach-tone-decr', .5)),  # not a control: it comes with body fat
 'hips': mix(two('hip/hip-scale-horiz', k=.6), two('buttocks/buttocks-volume', k=.7)),
 'neck': mix(two('neck/neck-scale-horiz', k=1.4), two('neck/neck-scale-depth', k=1.), ([('neck/neck-back-scale-depth-incr', .7)], [])), 'necklen': two('neck/neck-scale-vert', k=1.),
 'arms': mix(lr('armslegs', 'upperarm-muscle', k=1.2), lr('armslegs', 'upperarm-shoulder-muscle', k=.45), lr('armslegs', 'upperarm-scale-horiz', k=.15)), 'forearms': mix(lr('armslegs', 'lowerarm-muscle', k=1.1), lr('armslegs', 'lowerarm-scale-horiz', k=.35)),
 'thighs': mix(lr('armslegs', 'upperleg-muscle', k=1.1), lr('armslegs', 'upperleg-scale-horiz', k=.3)), 'calves': mix(lr('armslegs', 'lowerleg-muscle', k=1.), lr('armslegs', 'lowerleg-scale-horiz', k=.2)),
 'hands': lr('armslegs', 'hand-scale', k=.8), 'feet': lr('armslegs', 'foot-scale', k=.8),
}
FACE = {
 'headw': two('head/head-scale-horiz', k=.45), 'headh': two('head/head-scale-vert', k=.45), 'headd': mix(two('head/head-back-scale-depth', k=.8), two('head/head-scale-depth', k=.3)), 'facefat': two('head/head-fat', k=.9),
 'foreh': two('forehead/forehead-scale-vert', k=.8), 'foreslope': two('forehead/forehead-nubian', k=.7), 'temples': two('forehead/forehead-temple', k=.8),
 'browridge': two('eyebrows/eyebrows-trans', BF, .8), 'browh': two('eyebrows/eyebrows-trans', UD, .7), 'browtilt': two('eyebrows/eyebrows-angle', UD, .8),
 'eyesize': lr('eyes', 'eye-scale', k=.9), 'eyeopen': lr('eyes', 'eye-height2', k=1.), 'eyegap': lr('eyes', 'eye-trans', IO, .9), 'eyeslant': mix(lr('eyes', 'eye-corner2', UD, 1.3), lr('eyes', 'eye-corner1', ('up', 'down'), .6)), 'eyedeep': mix(lr('eyes', 'eye-push1', ('out', 'in'), .6), lr('eyes', 'eye-push2', ('out', 'in'), .6)),
 'eyebags': lr('eyes', 'eye-bag', k=1.), 'eyefold': mix(lr('eyes', 'eye-epicanthus', ('out', 'in'), .8), lr('eyes', 'eye-eyefold', ('up', 'down'), .5)),
 'nosel': two('nose/nose-scale-vert', k=.8), 'nosew': two('nose/nose-width3', k=1.), 'nosetop': two('nose/nose-width1', k=.9), 'nosemid': two('nose/nose-width2', k=.9), 'nosesize': two('nose/nose-scale-horiz', k=.6), 'nosecurve': two('nose/nose-curve', ('concave', 'convex'), .8), 'nosehump': two('nose/nose-hump', k=1.), 'nosetip': two('nose/nose-point', UD, .9), 'tipw': two('nose/nose-point-width', k=.8), 'flare': two('nose/nose-flaring', k=.9), 'noseout': two('nose/nose-scale-depth', k=.7),
 'broken': ([('nose/nose-compression-compress', .5), ('asym/asym-nose-1-l', .9), ('asym/asym-nose-2-l', .5), ('nose/nose-hump-incr', .3)], [('nose/nose-compression-compress', .5), ('asym/asym-nose-1-r', .9), ('asym/asym-nose-2-r', .5), ('nose/nose-hump-incr', .3)]),
 'mouthw': two('mouth/mouth-scale-horiz', k=.6), 'lipup': two('mouth/mouth-upperlip-volume', k=.8), 'liplow': two('mouth/mouth-lowerlip-volume', k=.8), 'mouthtilt': two('mouth/mouth-angles', UD, .7), 'mouthout': two('mouth/mouth-trans', BF, .5),
 'jaw': two('chin/chin-bones', k=1.), 'chinw': two('chin/chin-width', k=.9), 'chinh': two('chin/chin-height', k=.6), 'chinout': two('chin/chin-prominent', k=.8), 'cleft': one(('chin/chin-cleft-incr', 1.)), 'jawdrop': two('chin/chin-jaw-drop', k=.6), 'taper': one(('chin/chin-triangle', .9)), 'underchin': one(('neck/neck-double-incr', .9)),
 'cheekb': lr('cheek', 'cheek-bones', k=1.), 'cheekv': lr('cheek', 'cheek-volume', k=.8), 'ears': lr('ears', 'ear-scale', k=.6), 'earwing': lr('ears', 'ear-wing', k=.9),
}
FORMS = ['oval', 'round', 'square', 'rectangular', 'triangular', 'invertedtriangular', 'diamond']
for i, n in enumerate(FORMS): FACE[f'form{i}'] = one((f'head/head-{n}', .9))
# Nobody is the same on both sides. The first eight are the eight's own, in roster order; the numbers are what each of them has.
LOP = [SHAPES[n]['asym'] for n in ('achterberg', 'quintanal', 'varnhagen', 'valadao', 'obiora', 'vaskelis', 'rawhiti', 'kobakhia')]
for i, a in enumerate(LOP): FACE[f'lop{i}'] = one(*[(f'asym/{n}', k * 1.5) for n, k in a])

EVEN = dict(african=1, asian=1, caucasian=1); MID = dict(mus=.9, wt=.4, hgt=0.)
quads = mh.base()[2]['body']; Q = quads[:, :, 0]
def points(v):
    """Everything about a man that is a place and not skin: joints, eyeballs, finger and toe tips, and the size of the eyeballs."""
    F = mh.base()[2]; eye = [[np.ptp(v[np.unique(F[f'helper-{s}-eye'][:, :, 0]), 0]) / 2 for s in 'lr'] + [0]]
    return np.concatenate([B.joints(v), [mh.joint(v, f'eye.{s}') for s in 'LR'], [mh.joint(v, f'finger3-3.{s}', 'tail') for s in 'LR'], [mh.joint(v, f'toe1-2.{s}', 'tail') for s in 'LR'], eye])
SKULL = dict(skull=(.002, .005, .0005, .85))
def full(mus=.9, wt=.4, hgt=0., ideal=0., old=.08, eth=EVEN, uleg=0., arm=0., add=(), trap=.015, sharp=.9, ear=0., head=None, size=None, femme=False):
    """The whole way of bodies.py with these settings, on a man of 1.80 m. Returns skin and points before and after the last smoothing."""
    v = mh.macro(eth, old, mus, wt, hgt, ideal); mh.pair(v, 'armslegs/upperlegs-height', uleg); mh.pair(v, 'armslegs/lowerlegs-height', uleg * .8)
    for n, k in add: mh.add(v, n, k)
    if femme: v = MM.studio().B.v + MM.studio().macro(g='female', race=eth, muscle=.62, weight=.42, height=.5, prop=.75)
    v = B.stretch_arms(v, 1 + arm, WEIGHTS); b = v[:NB]; k = size[0] if size else 1.8 / np.ptp(b[:, 1]); v = v * k; v[:, 1] -= (dy := size[1] if size else v[:NB, 1].min()); _h['size'] = (k, dy); v[:, 2] -= mh.joint(v, 'upperleg01.L')[2]
    v = head_size(v, head); v = B.traps(B.vault(v, SKULL), trap); v = B.define(v, sharp * .5); v = B.cauliflower(v, ear, 5) if ear else v; v = B.delts(v)
    # muscle as it was sculpted for MMAnager (mmanager.py): all of it on a trained, lean man, less on a slight or a heavy one
    v[:NB] += mh.vnormals(v[:NB], Q) * (MM.height() * (sharp / .9) * (.25 + .75 * min(1, mus / .9)) * float(np.interp(wt, [0, .4, 1], [1.1, 1, .45])))[:, None]; return v
_h = {}
def head_size(v, f):
    """As in bodies.py, but by a given factor: a longer face must stay longer."""
    b = v[:NB]; top = b[:, 1].max(); e = mh.joint(v, 'eye.L'); m = (np.abs(b[:, 0]) < .02) & (b[:, 2] > e[2] - .02) & (b[:, 1] > top - .29); f = f or float(np.clip((.130 * 1.8 + .003) / (top - b[m, 1].min()), .88, 1.04)); _h['f'] = f
    w = (WEIGHTS[:, [ID[x] for x in ('head', 'jaw', 'eyeL', 'eyeR')]].sum(1))[:, None]; w = w * w * (3 - 2 * w); c = mh.joint(v, 'neck03'); n = np.nonzero(WEIGHTS.sum(1) == 0)[0]; w[n] = (v[n, 1] > c[1] + .02)[:, None]; return v + (c + (v - c) * f - v) * w

def squeeze(name, raw):
    """gzip under another name: hosts that would not compress a .bin leave it alone, and none unpacks it on the way."""
    import gzip
    with open(f'{OUT}/{name}', 'wb') as f: f.write(gzip.compress(raw, 9, mtime=0))
def pack8(d):
    s = max(1e-7, np.abs(d).max()); return s, np.clip(np.round(d / s * 127), -127, 127).astype(np.int8)
def shape():
    os.makedirs(OUT, exist_ok=True); blob, morphs = [], {}; at = lambda: sum(len(x) for x in blob)
    base = full(); hf, sz = _h['f'], _h['size']; b0, p0 = base[:NB], points(base); np.save(f'{TMP}/creator_base.npy', base)
    lo, hi = b0.min(0), b0.max(0); head = dict(lo=lo.round(6).tolist(), hi=hi.round(6).tolist(), points=len(p0), base=at()); blob.append(((b0 - lo) / (hi - lo) * 65535).round().astype(np.uint16).tobytes()); head['p0'] = p0.round(5).tolist()
    # ---- mass, muscle and height: 27 bodies, boiled down to the few directions in which they really differ
    K = [0., .5, 1.]; HG = [-.8, 0., .8]; grid = []
    for m in K:
        for w in K:
            for h in HG: v = full(mus=m, wt=w, hgt=h); grid.append(np.concatenate([(v[:NB] - b0).ravel(), 6 * (points(v) - p0).ravel()]))
    G = np.array(grid); U, S, Vt = np.linalg.svd(G, full_matrices=False); R = 12; print('grid: singular values', (S / S[0]).round(4)[:16]); C = U[:, :R] * S[:R]; err = G - C @ Vt[:R]; e = np.linalg.norm(err[:, :NB * 3].reshape(27, NB, 3), axis=2); print(f'grid with {R}: worst vertex {e.max() * 1000:.2f} mm, mean {e.mean() * 1000:.3f}')
    head['grid'] = dict(n=R, at=at(), scale=[], pscale=[], c=[]); cs = []
    for r in range(R): s, q = pack8(Vt[r, :NB * 3]); ps = max(1e-9, np.abs(Vt[r, NB * 3:]).max() / 6); blob.append(q.tobytes()); blob.append(np.round(Vt[r, NB * 3:] / 6 / ps * 32767).astype(np.int16).tobytes()); head['grid']['scale'].append(s / 127); head['grid']['pscale'].append(ps / 32767)
    head['grid']['c'] = C.round(5).tolist()
    # ---- one morph per control and direction
    def morph(name, v, ref=base, pref=None):
        d = v[:NB] - ref[:NB]; p = points(v) - (points(ref) if pref is None else pref); l = np.linalg.norm(d, axis=1); i = np.nonzero(l > 1e-4)[0]; s, q = pack8(d[i] if len(i) else d[:1]); ps = max(1e-9, np.abs(p).max()); dense = len(i) > NB * .55
        if dense: s, q = pack8(d)
        morphs[name] = [at(), 0 if dense else len(i), s / 127, ps / 32767]
        if not dense: blob.append(i.astype(np.uint16).tobytes()); blob.append(b'' if len(i) % 2 == 0 else b'\0\0')
        blob.append(q.tobytes()); blob.append(np.round(p / ps * 32767).astype(np.int16).tobytes()); n = at() % 4; blob.append(b'\0' * (-n % 4)); print(f'{name:12s} {"all" if dense else len(i):>6} max {l.max() * 1000:.1f} mm') if '-v' in sys.argv else None
    morph('ideal+', full(ideal=1.)); morph('ideal-', full(ideal=-1.)); morph('old+', full(old=1.)); morph('afro+', full(eth=dict(african=1))); morph('asia+', full(eth=dict(asian=1)));  # the base is an even mix of three, so the third is what the other two leave
    morph('legs+', full(uleg=1.)); morph('legs-', full(uleg=-1.)); morph('reach+', full(arm=.15)); morph('reach-', full(arm=-.15))
    morph('femme+', full(femme=True, trap=.004, sharp=.25))
    morph('traps+', full(trap=.032, size=sz)); morph('traps-', full(trap=.0, size=sz)); morph('cut+', full(sharp=1.7, add=[('stomach/stomach-tone-incr', .7)])); morph('cut-', full(sharp=.1, add=[('stomach/stomach-tone-decr', .5)])); morph('cauli+', full(ear=1., head=hf, size=sz))
    for n, (p, m) in {**BODY, **FACE}.items():
        q = dict(head=hf, size=sz); morph(n + '+', full(add=p, **q)); m is None or morph(n + '-', full(add=m, **q))
    # ---- the fold of the armpit when an arm goes up, for a light, a middling and a heavy man
    head['lift'] = []; W = np.load(f'{TMP}/headkicked_shared.npz')['W']
    for w in (.15, .45, .85):
        v = full(wt=w); up, un = B.lifted(v, B.joints(v), W); i = np.nonzero((np.linalg.norm(up, axis=1) > 3e-4) | (np.linalg.norm(un, axis=1) > .02))[0]; head['lift'].append([at(), len(i)]); blob.append(i.astype(np.uint16).tobytes() + (b'' if len(i) % 2 == 0 else b'\0\0')); blob.append(np.clip(up[i] / B.LIFT * 127, -127, 127).round().astype(np.int8).tobytes()); blob.append(np.clip(un[i] / 2 * 127, -127, 127).round().astype(np.int8).tobytes()); blob.append(b'\0' * (-at() % 4))
    print('lift', head['lift'])
    ex = B.expressions(np.ptp(b0[:, 1]) / 17.4); i = np.nonzero(np.abs(ex).max((0, 2)) > 0)[0]; head['face'] = [at(), len(i)]; blob.append(i.astype(np.uint16).tobytes() + (b'' if len(i) % 2 == 0 else b'\0\0')); blob.append(ex[:, i].transpose(1, 0, 2).tobytes()); blob.append(b'\0' * (-at() % 4))
    head['morphs'] = morphs; squeeze('shape.hkz', b''.join(blob)); json.dump(head, open(f'{OUT}/shape.json', 'w'), separators=(',', ':')); print('shape', at() // 1024, 'KB,', os.path.getsize(f'{OUT}/shape.hkz') // 1024, 'KB packed,', os.path.getsize(f'{OUT}/shape.json') // 1024, 'KB json,', len(morphs), 'morphs')

# ------------------------------------------------------------------ what he wears and what grows on him, on the base body
class Pack:
    """Arrays one behind the other, each on a multiple of four, and a table that says what lies where."""
    def __init__(s): s.b, s.n = [], 0
    def put(s, a):
        a = np.ascontiguousarray(a); k = {'uint8': 'u8', 'int8': 'i8', 'uint16': 'u16', 'int16': 'i16', 'uint32': 'u32', 'float32': 'f32'}[a.dtype.name]; at = s.n; raw = a.tobytes(); raw += b'\0' * (-len(raw) % 4); s.b.append(raw); s.n += len(raw); return [k, at, int(a.size)]
    def save(s, name): (squeeze if name.endswith('.hkz') else lambda n, r: open(f'{OUT}/{n}', 'wb').write(r))(name, b''.join(s.b)); return os.path.getsize(f'{OUT}/{name}')
def base_man():
    """The base body as skins.py and kit.py want a man."""
    v = np.load(f'{TMP}/creator_base.npy'); W0 = B.even(WEIGHTS, mh.base()[0], quads); J = B.joints(v); b = v[:NB]; F = mh.base()[2]
    eye = {s: dict(c=mh.joint(v, f'eye.{s}').tolist(), r=float(np.ptp(v[np.unique(F[f'helper-{s.lower()}-eye'][:, :, 0]), 0]) / 2)) for s in 'LR'}
    M = dict(lo=b.min(0).tolist(), hi=b.max(0).tolist(), joints=J.tolist(), eye=eye, anchors=B.anchors(v, J, W0)); return v, b, mh.vnormals(b, Q), M, {n: J[i] for i, n in enumerate(NAMES)}
HAIRS = ['bald', 'shaved', 'buzz', 'short', 'fade', 'receding', 'horseshoe', 'undercut', 'curly', 'afro', 'cornrows', 'tied', 'topknot', 'mohawk', 'widehawk', 'flattop']
BEARDS = ['none', 'stubble', 'moustache', 'goatee', 'full', 'long', 'strap', 'sideburns', 'chin', 'boxed']
BROWS = ['natural', 'thin', 'thick', 'arched', 'straight']
@functools.lru_cache(1)  # it replaces functions of kit and skins: once
def styles():
    """Haircuts and beards the eight do not have, in the terms of skins.py and kit.py."""
    import kit as K, skins as S
    sm = S.sm; H = K.HAIR; C = S.HAIRCUT
    H.update(shaved=None, fade=dict(top=.015, side=.002, kind=1), receding=dict(top=.010, side=.005, kind=1), horseshoe=dict(top=.008, side=.006, kind=0), undercut=dict(top=.020, side=.0012, kind=1), afro=dict(top=.030, side=.026, kind=2), tied=H['long-tied'], widehawk=dict(top=.018, side=.0015, kind=1), flattop=dict(top=.024, side=.002, kind=0))
    C.update(shaved=((.0, .5, .8), .3), fade=((.0, .02, 1), .40), receding=((.0, .50, .85), .5), horseshoe=((.15, .8, .9), .3), undercut=((.0, .16, .6), .20), afro=((.55, 1, 1), .22), tied=C['long-tied'], widehawk=((.0, .12, .19), .24), flattop=((.0, .05, 1), .22))
    S.RECESS.update(receding=.34, fade=.05, afro=-.03, undercut=.02, flattop=-.02, horseshoe=.3)
    # bald on top: hair from ear to ear round the back, thinning towards the crown
    S.CUTS['horseshoe'] = lambda P, el, az, sc, d: d * sm(.62 + .10 * np.clip(az - 1.2, 0, 2), .34 + .10 * np.clip(az - 1.2, 0, 2), el) * sm(.75, 1.05, az)
    S.CUTS['receding'] = lambda P, el, az, sc, d: d * (1 - .45 * sm(.9, 1.3, el))
    S.CUTS['undercut'] = lambda P, el, az, sc, d: np.maximum(d, sm(.02, .10, sc) * sm(.62, .72, el + .16 * np.cos(2 * az)))
    S.CUTS['fade'] = lambda P, el, az, sc, d: d * np.maximum(sm(.12, .62, el), sm(1.0, .75, az))
    strip = lambda P, w: sm(w, w * .62, np.abs(P[:, 0]))
    S.CUTS['widehawk'] = lambda P, el, az, sc, d: np.maximum(d, sm(0, .2, sc) * strip(P, .060) * (el > -.45))
    K.LENGTH['undercut'] = lambda b, n, hi, ln, d, sc, az, el, head: np.maximum(d * .0012, d ** .7 * head * .021 * sm(.60, .86, el + .16 * np.cos(2 * az)) * np.interp(az, [0, 1.5, 3.1], [1, .85, .6]))
    K.LENGTH['widehawk'] = lambda b, n, hi, ln, d, sc, az, el, head: np.maximum(d * .0014, strip(b, .060) * sm(0, .25, sc) * sm(-.45, .1, el) * head * .017 * np.interp(az, [0, 1.5, 3.1], [1, 1, .7]))
    K.LENGTH['flattop'] = lambda b, n, hi, ln, d, sc, az, el, head: np.where(el > .3, np.minimum(np.clip((hi[1] + .021 - b[:, 1]) / np.maximum(n[:, 1], .45), .003, .045), .016 / np.sqrt(np.clip(1 - n[:, 1] ** 2, .02, 1))) * sm(.3, .5, el) * sm(.02, .2, sc) * np.maximum(d, .6), ln)
    K.LENGTH['afro'] = lambda b, n, hi, ln, d, sc, az, el, head: ln * np.interp(el, [-.6, -.1, .5], [.45, .85, 1])
    K.GROW.update(shaved=(0, 1, 0, 0, .1), fade=(2600, 1.6, .6, .12, .20), receding=(1700, 1.6, .6, .1, .19), horseshoe=(1500, 1.2, .5, .1, .17), undercut=(2400, 1.9, .66, .10, .20), afro=(3000, 1.45, .25, 1.1, .20), tied=K.GROW['long-tied'], widehawk=(3000, 1.9, .40, .12, .22), flattop=(2800, 1.12, .12, .05, .20))
    line = lambda P, A, jawl: sm(.021, .012, np.abs(P[:, 1] - jawl - .004))  # along the edge of the jaw
    def tache(P, A, m, mw):
        # fullest under the nose, thinner towards the corners of the mouth and a little way past and down beside them
        x = np.abs(P[:, 0]) / mw; y = P[:, 1] - A['mouth'][1]; up = .0225 - .012 * np.clip(x - .4, 0, 1.3); lip = np.hypot(P[:, 0] / (mw * .98), y / .0095)
        return sm(1.05, 1.3, lip) * sm(1.62, 1.38, x) * sm(-.014, -.004, y) * sm(up + .0055, up, y) * sm(A['chin'][2] - .042, A['chin'][2] - .026, P[:, 2]) * (sm(.0, .004, np.abs(P[:, 0])) * .5 + .5)
    S.SHAVES.update(moustache=lambda P, A, f, m, g, j, mw: tache(P, A, m, mw), full=lambda P, A, f, m, g, j, mw: np.maximum(f, tache(P, A, m, mw)), goatee=lambda P, A, f, m, g, j, mw: np.maximum(g * sm(A['mouth'][1] + .002, A['mouth'][1] - .004, P[:, 1]), tache(P, A, m, mw)))
    S.SHAVES.update(long=lambda P, A, f, m, g, j, mw: np.maximum(f, tache(P, A, m, mw)), boxed=lambda P, A, f, m, g, j, mw: np.maximum(f * sm(A['mouth'][1] + .012, A['mouth'][1] - .010, P[:, 1] - .30 * np.abs(P[:, 0])), tache(P, A, m, mw)), chin=lambda P, A, f, m, g, j, mw: f * sm(mw * 1.05, mw * .55, np.abs(P[:, 0])) * sm(A['mouth'][1] - .006, A['mouth'][1] - .016, P[:, 1]), sideburns=lambda P, A, f, m, g, j, mw: f * sm(mw * 1.5, mw * 2.0, np.abs(P[:, 0])) * sm(A['jawY'] + .004, A['jawY'] + .022, P[:, 1]), strap=lambda P, A, f, m, g, j, mw: f * line(P, A, j))
    K.BEARD.update(long=.016, boxed=.0045, chin=.0075, sideburns=.0058, strap=.0042); K.WHISKERS.update(long=(3400, .030), boxed=(2600, .0080), chin=(900, .014), sideburns=(900, .0095), strap=(1000, .0075))
    # Measured across the hairline and not up and down: at the temples the line stands on end, and what was meant to thin out over two centimetres went from skin to full hair in one step. Its wobble is wide and shallow here; the painter breaks the edge up hair by hair.
    def scalp(P, J, hi, style):
        c = np.array([0, hi[1] - .098, J['head'][2] + .012]); d = P - c; az = np.abs(np.arctan2(d[:, 0], d[:, 2])); el = np.arctan2(d[:, 1], np.hypot(d[:, 0], d[:, 2])); L = S._hairline(S.RECESS.get(style, 0)); a = np.clip(az, 0, 3.15); steep = (L(np.clip(a + .03, 0, 3.15)) - L(np.clip(a - .03, 0, 3.15))) / .06 / np.maximum(np.cos(el), .4) * sm(1.24, 1.12, az)
        return (el - L(a)) / np.sqrt(1 + np.minimum(np.abs(steep), 3) ** 2 * .5) - .12 * (S.fbm(P, 30, 3, 51) - .5) - .05 * (S.fbm(P, 170, 2, 52) - .5), az, el
    S.scalp = K.scalp = scalp; plain = S.beard_region
    def beard_region(P, J, hi, A):
        # a beard goes on up in front of the ear until it meets the hair, and it ends behind along the edge of the jaw
        # (the landmark called ear is the cheek a good two centimetres in front of it)
        ear = A['ear'] - [0, 0, .030]; out = plain(P, J, hi, dict(A, ear=ear)); _, az, el = scalp(P, J, hi, ''); y = P[:, 1]; burn = sm(1.02, 1.20, az) * sm(1.40, 1.27, az) * sm(.10, -.30, el) * sm(ear[1] - .075, ear[1] - .035, y)
        for k in ('full', 'long', 'boxed'): out[k] = out[k] * sm(A['jawY'] - .036, A['jawY'] - .010, y)  # long hairs far down the throat look like a mistake
        for k, f in (('full', .62), ('long', .7), ('boxed', .55), ('stubble', .75), ('sideburns', .8), ('strap', .5)): out[k] = np.maximum(out[k], f * burn)
        return out
    S.beard_region = K.beard_region = beard_region
    coverage_ = S.coverage
    grows = []
    def coverage(P, J, hi, style, *a, **k):
        """The cut, on the hairline of temples(); back and sides of a short one are clipped down to MMAnager's hairline, not bare."""
        d = coverage_(temples(S, P, J), J, hi, style, *a, **k); c = CLIP.get(style, 0)
        if not c: return d
        if not grows: grows.append((base_man()[1][K.RV_POS], MM.at_verts(S)[0]))
        at, line = grows[0]; e = at[:, 1] > 1.55; return np.maximum(d, c * S.sm(.2, .9, lookup(at[e], line[e], temples(S, P, J))) * (P[:, 1] > 1.55))
    S.coverage = K.coverage = coverage
    S.BROWS.update(natural=(.002, .0042), thin=(.0028, .0031), thick=(.0004, .0060), arched=(.0050, .0043), straight=(-.0012, .0046))
    return K, S
CLIP = dict(short=.58, buzz=.46, receding=.58, curly=.32, afro=.70, tied=.90, flattop=.25, fade=.14, horseshoe=.40)  # how dense the clipped sides are
def temples(S, P, J):
    """Where to look up whether hair grows at P: at the temples a little further back, which brings the line forward there. Left alone it turned back so early that a short cut looked like a cap from the side."""
    y, z = P[:, 1] - J['eyeL'][1], P[:, 2] - J['eyeL'][2]; o = P.copy(); o[:, 2] -= .022 * S.sm(.004, .030, y) * S.sm(.092, .060, y) * S.sm(-.100, -.066, z) * S.sm(.025, .045, np.abs(P[:, 0])); return o
def lookup(P, val, at):
    from scipy.spatial import cKDTree; d, i = cKDTree(P).query(at, k=4); w = 1 / (d + 5e-4); return (val[i] * w).sum(1) / w.sum(1)
def garments():
    K, S = styles(); v, b, n, M, J = base_man(); F = mh.base()[2]; P = Pack(); meta = {}
    def part(name, make):
        k = K.Kit(); skip = make(k); vv = np.concatenate(k.v); uv = np.concatenate(k.uv); m = np.concatenate(k.m); w = np.concatenate(k.w); t = np.concatenate(k.t); i = np.argsort(-w, 1)[:, :4]; q = np.take_along_axis(w, i, 1); q /= q.sum(1, keepdims=True); qi = np.floor(q * 255 + .5).astype(int); qi[:, 0] += 255 - qi.sum(1); lo, hi = vv.min(0), vv.max(0)
        mt = np.concatenate([m * 255, np.concatenate(k.k)[:, None] * 255, np.concatenate(k.loose)[:, None] * 40], 1).astype(np.uint8)
        meta[name] = dict(lo=lo.round(5).tolist(), hi=hi.round(5).tolist(), pos=P.put(np.round((vv - lo) / np.maximum(hi - lo, 1e-6) * 65535).astype(np.uint16)), uv=P.put(np.round(uv * 32768).astype(np.uint16)), bi=P.put(i.astype(np.uint8)), bw=P.put(np.clip(qi, 0, 255).astype(np.uint8)), mat=P.put(mt), tri=P.put(t.astype(np.uint16)))
        if skip is not None: meta[name]['skip'] = P.put(np.packbits(skip))
        print(name, len(vv), 'points', len(t), 'triangles')
    def gloves(k): s = np.zeros(NB, bool); [s.__ior__(K.glove(k, M, J, b, n, x)[1]) for x in 'LR']; return s
    part('gloves', gloves)
    for i, c in enumerate(('board', 'muayThai', 'vale')):
        part(f'shorts{i}', lambda k: K.shorts(k, M, J, b, n, c, c)); meta[f'shorts{i}'].update(span=K.SPAN[c], hem=round(K.HEM[c], 2))
    for s in 'LR':
        y = J['shin' + s][1]
        def knee(k): K.band(k, J, b, n, s, y + .115, y - .12, ('thigh', 'shin'), .0032, 1); return (K.wsum([x + s for x in ('thigh', 'shin', 'foot', 'glute')]) > .9) & (b[:, 1] < y + .100) & (b[:, 1] > y - .105)  # the cap of a bent knee would come through
        part('knee' + s, knee)
        def ankle(k): y = J['foot' + s][1]; heel = np.hypot(b[:, 1] - (y - .055), b[:, 2] - (J['foot' + s][2] - .058)) - .040; lie_ = np.where(K.wsum(['shin' + s, 'foot' + s, 'toe' + s]) > .9, np.minimum.reduce([y + .10 - b[:, 1], J['toe' + s][2] - .045 - b[:, 2], heel]), -1.); K.shell(k, b, n, lie_ > 0, np.full(NB, .0030), lambda p, nn: np.repeat(K.swatch(1), len(p), 0), .9, .5, it=1, cuts=(0.,), field=lie_); return lie_ > .013
        part('ankle' + s, ankle)
    def mouth(k):
        for p, sw in (('helper-upper-teeth', 0), ('helper-lower-teeth', 2)):
            q = F[p][:, :, 0]; u, inv = np.unique(q, return_inverse=True); q = inv.reshape(-1, 4); tv = v[u].copy(); fr = tv[:, 2] > tv[:, 2].max() - .012
            if 'lower' in p: tv[:, 1] = np.minimum(tv[:, 1], tv[fr, 1].max())
            else: tv[:, 1] = np.maximum(tv[:, 1], tv[fr, 1].min()); c = tv.mean(0); tv = c + (tv - c) * [1.05, 1.0, 1.06]
            keep = tv[q][:, :, 2].min(1) > tv[:, 2].max() - (.034 if 'upper' in p else .020); q = q[keep]; u2, inv = np.unique(q, return_inverse=True); q = inv.reshape(-1, 4); tv = tv[u2]
            k.add(tv, np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), np.eye(len(NAMES))[[ID['jaw' if 'lower' in p else 'head']] * len(u2)], K.swatch(3 if sw == 0 else 9), .45, 0, 1)
    part('mouth', mouth)
    part('bun0', lambda k: K.bun(k, M, J, b, 1.05)); part('bun1', lambda k: K.bun(k, M, J, b, .45))
    A = S.landmarks(v, J); size = P.save('kit.hkz'); print('garments', size // 1024, 'KB')
    marks = dict(mouth=A['mouth'].round(5).tolist(), chin=A['chin'].round(5).tolist(), ear=A['ear'].round(5).tolist(), mouthW=round(A['mouthW'], 5)); return dict(parts=meta, marks=marks)
def crew():
    """What the referee and the corner teams wear, from MMAnager, fitted to the base body like any other garment: a second kitbag, because nobody needs it to make a fighter."""
    from PIL import Image; v, b, n, M, J = base_man(); W0 = B.even(WEIGHTS, mh.base()[0], quads)[:NB]; got = MM.clothes(v, W0, NAMES); P = Pack(); meta = {}
    for name, g in got.items():
        vv = g['v']; lo, hi = vv.min(0), vv.max(0); w = g['w']; i = np.argsort(-w, 1)[:, :4]; q = np.take_along_axis(w, i, 1); q /= q.sum(1, keepdims=True); qi = np.floor(q * 255 + .5).astype(int); qi[:, 0] += 255 - qi.sum(1); shoe = name == 'shoes'
        mt = np.stack([np.full(len(vv), .5 if shoe else .86) * 255, np.full(len(vv), .35 if shoe else .1) * 255, np.full(len(vv), 1. if shoe else 0.) * 255, np.full(len(vv), g['slack']) * 40], 1).astype(np.uint8)
        meta[name] = dict(lo=lo.round(5).tolist(), hi=hi.round(5).tolist(), pos=P.put(np.round((vv - lo) / np.maximum(hi - lo, 1e-6) * 65535).astype(np.uint16)), uv=P.put(np.round(np.clip(g['uv'], 0, 1.999) * 32768).astype(np.uint16)), bi=P.put(i.astype(np.uint8)), bw=P.put(np.clip(qi, 0, 255).astype(np.uint8)), mat=P.put(mt), tri=P.put(g['t'].astype(np.uint16)), skip=P.put(np.packbits(g['cover'])))
    print('crew', P.save('crew.hkz') // 1024, 'KB'); f = f'{OUT}/crew.webp'; Image.fromarray((np.clip(MM.crew_sheet(got), 0, 1) * 255 + .5).astype(np.uint8)).save(f, quality=86, method=6); print(f, os.path.getsize(f) // 1024, 'KB'); return dict(parts=meta)
def growth():
    K, S = styles(); v, b, n, M, J = base_man(); A = S.landmarks(v, J); hi = np.array(M['hi']); K.CHEST['base'] = 1500; line, chin = MM.at_verts(S); at = b[K.RV_POS]; up = at[:, 1] > J['head'][1] - .06; line[up] = lookup(at[up], line[up], temples(S, at[up], J)); out = dict(hair={}, beard={}, brow={}); total = 0
    def lengths(P, L):
        h = K.hair(L, M, J, b, n, A)
        if h is None: return dict(n=0)
        ln = np.zeros(NB); kd = np.zeros(NB); used = {}; # back from drawn vertices to skin points
        key = np.round(h['v'] * 1e6).astype(np.int64); bk = {tuple(x): i for i, x in enumerate(np.round(b * 1e6).astype(np.int64))}; ix = np.array([bk[tuple(x)] for x in key]); ln[ix] = h['len']; kd[ix] = h['kind']; on = np.unique(ix); return dict(at=P.put(on.astype(np.uint16)), len=P.put(np.clip(np.round(ln[on] / .05 * 65535), 0, 65535).astype(np.uint16)), kind=int(np.median(kd[on][ln[on] > 1e-4])) if (ln[on] > 1e-4).any() else 0)
    def hairs(P, sid, L, kinds):
        s = K.strands(sid, L, M, J, b, n, A); m = np.isin(s['kind'], kinds)
        if 0 in kinds or 1 in kinds: m &= (chin if 1 in kinds else line)[s['root']] > (.55 if 1 in kinds else .6) if L['beard'] not in ('long', 'sideburns') else True
        return dict(n=int(m.sum()), root=P.put(s['root'][m]), off=P.put(s['off'][m]), dir=P.put(s['dir'][m]), how=P.put(s['how'][m]), kind=P.put(s['kind'][m]))
    for i, h in enumerate(HAIRS):
        P = Pack(); L = dict(hair=h, beard='none'); out['hair'][str(i)] = dict(shell=lengths(P, L), strands=hairs(P, 'x', L, [0]) if K.GROW[h][0] else dict(n=0)); total += P.save(f'hair{i}.bin') if P.n else 0; print(h, P.n // 1024, 'KB', out['hair'][str(i)]['strands']['n'])
    for i, h in enumerate(BEARDS):
        if h == 'none': out['beard']['0'] = dict(shell=dict(n=0), strands=dict(n=0)); continue
        P = Pack(); L = dict(hair='bald', beard=h); out['beard'][str(i)] = dict(shell=lengths(P, L) if K.BEARD[h] else dict(n=0), strands=hairs(P, 'x', L, [1])); total += P.save(f'beard{i}.bin'); print(h, P.n // 1024, 'KB')
    for i, h in enumerate(BROWS): P = Pack(); out['brow'][str(i)] = hairs(P, h, dict(hair='bald', beard='none'), [2, 3, 4]); total += P.save(f'brow{i}.bin')
    P = Pack(); out['body'] = hairs(P, 'base', dict(hair='bald', beard='none'), [5]); total += P.save('bodyhair.bin'); print('hair', total // 1024, 'KB in all'); return out

# ------------------------------------------------------------------ skin, taken apart into layers the game mixes in the colours asked for
def layers():
    """skins.py paints a man in his own colours. Here the same marks are kept apart, so that one set serves every tone, age and body:
    a (2048): R light and dark, G redness, B moles     f: palms and soles, lips, nipples     g: nails, tired skin under the eyes, rims of the lids
    h: crevices, oil, inside of the mouth     i: body hair, veins, ridges between muscles     n: slopes of the muscles, R G, and the grooves, B     o: slopes of veins (body) and of lines that come with age (head)"""
    K, S = styles(); from PIL import Image; from scipy.ndimage import gaussian_filter; from scipy.spatial import cKDTree; import subprocess
    v, b, n, M, J = base_man(); sm, I, fbm, noise = S.sm, S.interp, S.fbm, S.noise; W = S.W; P = I(b); N = I(n); N /= np.linalg.norm(N, axis=1, keepdims=True); w = lambda *ns: I(sum(W[:, ID[x]] for x in ns)); A = S.landmarks(v, J)
    exe, T = f'{TMP}/ao', f'{TMP}/ao_'; os.path.exists(exe) or subprocess.run(['g++', '-O3', '-o', exe, f'{os.path.dirname(os.path.abspath(__file__))}/ao.cpp'], check=True); b.astype(np.float32).tofile(T + 'v'); n.astype(np.float32).tofile(T + 'n'); S.TRI.astype(np.uint32).tofile(T + 't'); subprocess.run([exe, T + 'v', T + 'n', T + 't', T + 'o', '160', '.35'], check=True); ao = np.fromfile(T + 'o', np.float32)
    seed = 31; head = w('head', 'jaw', 'eyeL', 'eyeR'); body = 1 - head; red = np.zeros(len(P)); val = np.ones(len(P)); hands = w(*[x for x in NAMES if x.startswith('hand') or x[0] == 'f' and x[1].isdigit()]); feet = w('footL', 'footR', 'toeL', 'toeR')
    val *= 1 + .16 * (fbm(P, 14, 4, seed) - .5) + .09 * (fbm(P, 90, 3, seed + 5) - .5); red += .75 * (fbm(P, 16, 4, seed + 9) - .5) + .35 * (fbm(P, 130, 2, seed + 12) - .5) + S.ruddy(P, J, w) + I(S.CHEEK) * .14 + I(S.NOSE) * .28 + I(S.EAR) * .2 + .28 * hands + .35 * feet; val *= 1 - .05 * I(S.NOSE)
    for j, r, k in [('shinL', .075, .45), ('shinR', .075, .45), ('farmL', .055, .5), ('farmR', .055, .5), ('toeL', .05, .25), ('toeR', .05, .25)]:
        c = J[j] + ([0, 0, .05] if 'shin' in j else [0, 0, -.03] if 'farm' in j else [0, 0, 0]); g = np.exp(-((P - c) ** 2).sum(1) / r ** 2); red += k * g; val *= 1 - .15 * g
    G, V, L, h, M_ = relief(S, P, N, J, b, n, w, body, 31)
    cav = I(ao) * (1 - .22 * G); val *= 1 - .10 * (1 - np.clip(cav * 1.25, 0, 1)); red += .16 * (1 - np.clip(cav * 1.2, 0, 1))
    q = Q; e = np.concatenate([q[:, [i, (i + 1) % 4]] for i in range(4)]); e = np.concatenate([e, e[:, ::-1]]); cnt = np.bincount(e[:, 0], minlength=NB); sv = b.copy()
    for _ in range(14): acc = np.zeros_like(sv); np.add.at(acc, e[:, 0], sv[e[:, 1]]); sv = .5 * sv + .5 * acc / cnt[:, None]
    ridge = I(np.clip(((b - sv) * n).sum(1) / .0032, -1, 1)) * body * (1 - S.hands_feet(P))
    palmN = np.zeros(NB)
    for s in 'LR': o = np.array(M['anchors']['hand' + s][1:]); o /= np.linalg.norm(o); palmN += np.clip(n @ o - .15, 0, 1) * sum(W[:, ID[x]] for x in NAMES if x.endswith(s) and (x.startswith('hand') or x[0] == 'f' and x[1].isdigit()))
    sole = np.clip(-n[:, 1] - .3, 0, 1) * (W[:, ID['footL']] + W[:, ID['footR']] + W[:, ID['toeL']] + W[:, ID['toeR']]); palms = np.clip(I(palmN + sole) * 1.6, 0, 1)
    rng = np.random.default_rng(seed); mole = np.zeros(len(P)); tree = cKDTree(P)
    for i in list(rng.choice(np.nonzero(W[:, ID['head']] + W[:, ID['jaw']] < .5)[0], 60)) + list(rng.choice(np.nonzero((W[:, ID['head']] > .9) & (n[:, 2] > .3))[0], 5)):
        r = rng.uniform(.0009, .0021); near = tree.query_ball_point(b[i], r * 1.6)
        if near: mole[near] = np.maximum(mole[near], sm(r * 1.5, r * .6, np.linalg.norm(P[near] - b[i], axis=1)) * rng.uniform(.35, 1))
    U = np.stack([S.XS + .5, S.YS + .5], 1) / S.SIZE; nip = np.max([sm(.0165, .008, np.linalg.norm(U - [cx, .3005], axis=1) + .003 * (noise(P, 500, 2) - .5)) for cx in (.3255, .4365)], 0); lip = sm(.22, .62, I(S.LIP)) * sm(-.35, .1, N[:, 2]); bag = I(S.BAG) * head
    lid = np.max([sm(M['eye'][s]['r'] * 1.32, M['eye'][s]['r'] * 1.02, np.linalg.norm(P - np.array(M['eye'][s]['c']), axis=1)) for s in 'LR'], 0); nail = np.zeros(len(P))
    for s in 'LR':
        o = np.array(M['anchors']['hand' + s][1:]); o /= np.linalg.norm(o)
        for fi in range(1, 6): j3, j2 = J[f'f{fi}3{s}'], J[f'f{fi}2{s}']; ax = (j3 - j2) / np.linalg.norm(j3 - j2); c = j3 + ax * .016 - o * (.0065 if fi > 1 else .007); d = P - c; nail = np.maximum(nail, sm(.0062, .005, np.linalg.norm(np.cross(d, ax), axis=1)) * sm(.0085, .007, np.abs(d @ ax)) * (N @ o < -.25))
    cavity = I(S.inner_mouth(v, b)); cav = cav * (1 - cavity); ey = J['eyeL'][1]
    oil = np.clip(.40 + .42 * I(S.NOSE) + .36 * head * sm(ey + .02, ey + .05, P[:, 1]) + .10 * I(S.CHEEK) + .20 * w('deltL', 'deltR') + .10 * w('upper') - .25 * palms + .35 * lip + S.sheen(P), 0, 1)
    chest = np.exp(-(((P - np.array([0, J['uarmL'][1] - .09, J['upper'][2] + .16])) / [.10, .09, .09]) ** 2).sum(1)); low = np.exp(-(((P - np.array([0, J['spine2'][1] - .02, J['spine2'][2] + .16])) / [.022, .10, .06]) ** 2).sum(1)); legs = w('shinL', 'shinR') * .8 + w('thighL', 'thighR') * .35 + w('farmTL', 'farmTR', 'farmL', 'farmR') * .5; fur = np.clip((.35 + .65 * sm(.55, .8, noise(P * [1, .35, 1], 1100, 13))) * (chest + low + legs * .4), 0, 1)
    vein = sm(.055, .0, np.abs(fbm(P * [1, .55, 1], 24, 2, 40 + seed) - .5)) * (w('farmL', 'farmR', 'farmTL', 'farmTR') + .6 * w('uarmTL', 'uarmTR') + .5 * feet + .5 * hands)
    # slopes: relief() of skins.py with everything at full strength and the parts kept separate
    size, sz = S.image, S.SIZE; hi = gaussian_filter(size(h), 9) * .60 + gaussian_filter(size(M_), 3.4) * .85; extra = .00075 * gaussian_filter(size(V), 1.6) - .00042 * 2 * gaussian_filter(size(L), 1.5); grooves = gaussian_filter(size(G), 2.)
    A3 = b[S.TRI]; ar3 = np.linalg.norm(np.cross(A3[:, 1] - A3[:, 0], A3[:, 2] - A3[:, 0]), axis=1); U3 = S.UV[S.TUV]; d1, d2 = U3[:, 1] - U3[:, 0], U3[:, 2] - U3[:, 0]; arU = np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]); per = np.sqrt(np.maximum(arU, 1e-12) / np.maximum(ar3, 1e-12)); vs = np.zeros(NB); vc = np.zeros(NB); np.add.at(vs, S.TRI.ravel(), np.repeat(per, 3)); np.add.at(vc, S.TRI.ravel(), 1); uvm = gaussian_filter(size(I(vs / np.maximum(vc, 1))), 4)
    m = np.zeros((sz, sz), np.float32); m[S.YS, S.XS] = 1; m = np.clip(gaussian_filter(m, 3) * 2 - 1, 0, 1)
    def slope(x, b_): gx = (np.roll(x, -1, 1) - np.roll(x, 1, 1)) * .5 * sz * uvm; gy = (np.roll(x, -1, 0) - np.roll(x, 1, 0)) * .5 * sz * uvm; return np.stack([np.clip(-gx * m * .8, -.5, .5) + .5, np.clip(-gy * m * .8, -.5, .5) + .5, np.clip(b_, 0, 1)], -1)
    def save(name, im, to=1024, quality=80): f = f'{OUT}/skin_{name}.webp'; x = Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8)); (x if to == sz else x.resize((to, to), Image.LANCZOS)).save(f, quality=quality, method=6); print(f, os.path.getsize(f) // 1024, 'KB')
    # ---- the skin itself is MMAnager's (mmanager.py): a: tone, blood, roughness; its shading, oil, palms and body hair; its relief at full size. Ours stay what the sliders need apart: nails, tired eyes, lids, the inside of the mouth, lines of age
    C = MM.carry(S); fine = size(C['slope']); gm = size(I(vs / np.maximum(vc, 1))); m2 = np.zeros((sz, sz), np.float32); m2[S.YS, S.XS] = 1; edge = np.clip(gaussian_filter(m2, 1.2) * 2 - 1, 0, 1)[..., None]
    fine = np.clip(fine * edge * .8, -.5, .5) + .5; hd = size(C['head'].astype(np.float32)); dip = np.clip((gaussian_filter(size(C['ao']), 14) - size(C['ao'])) * 2.2, 0, 1)
    shade = np.clip(np.minimum(C['ao'] * 1.06, 1), 0, 1) * np.where(cavity > .3, np.clip(cav * 1.15, 0, 1), 1); slick = np.clip(.62 - (C['rough'] - .5) * 1.5, .1, .98) * (1 - .55 * C['palm'])
    save('a', size(np.stack([C['tone'], C['blood'], C['rough']], 1)), sz, 86); save('f', size(np.stack([C['palm'], lip * .4, 0 * lip], 1))); save('g', size(np.stack([nail * .7, bag, lid * .6], 1))); save('h', size(np.stack([shade, slick, cavity], 1)), sz, 80); save('i', size(np.stack([np.maximum(C['fur'], fur * .5), vein, ridge * .2 + .5], 1)), 1024, 76); save('n', np.concatenate([fine, dip[..., None]], -1), sz, 90); save('o', slope(extra, 0 * extra) * hd[..., None] + np.array([.5, .5, 0]) * (1 - hd[..., None]), 1024, 82)
def masks():
    """Where hair is dense, one small picture per cut, on the same atlas. Smooth: the painter in ownPaint.ts dissolves the edges into single hairs."""
    K, S = styles(); from PIL import Image; v, b, n, M, J = base_man(); I, fbm, sm, size = S.interp, S.fbm, S.sm, S.image; W = S.W; P = I(b); w = lambda *ns: I(sum(W[:, ID[x]] for x in ns)); A = S.landmarks(v, J); head = w('head', 'jaw', 'eyeL', 'eyeR')
    H = I(W[:, [ID['head'], ID['jaw'], ID['neck']]].sum(1)); near = H > .02; hx = np.array(M['hi']); PP = P[near]; ear = 1 - S.earzone(PP, J, hx); hd = w('head', 'neck')[near]; fd = head[near]
    def mask(name, val_): x = np.zeros(len(P)); x[near] = val_; f = f'{OUT}/{name}.webp'; Image.fromarray((np.clip(size(x), 0, 1) * 255 + .5).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS).save(f, quality=70, method=6); return os.path.getsize(f)
    tot = 0; C = MM.carry(S); line, chin = C['scalp'][near], C['beard'][near]; pick = slice(None, None, 7); line = lookup(PP[pick], line[pick], temples(S, PP, J))  # hairline and the edge of the beard as MMAnager has them; what is left of either is up to the cut
    for i, s in enumerate(HAIRS):
        d = np.minimum(S.coverage(PP, J, hx, s) * hd * ear, sm(.0, .8, line))
        if s == 'cornrows': rw = np.abs((S.rows(PP, J, hx)[0] + .5) % 1 - .5) * 2; d = d * (.22 + .78 * sm(.86, .62, rw))
        tot += mask(f'hair{i}', d)
    for i, s in enumerate(BEARDS[1:]): tot += mask(f'beard{i + 1}', np.minimum(np.clip(S.beard_region(PP, J, hx, A)[s] * (1.08 - .26 * fbm(PP, 60, 3, 21)) * fd, 0, 1), sm(.0, .7, chin) if s not in ('long', 'sideburns') else 1))
    for i, s in enumerate(BROWS): tot += mask(f'brow{i}', S.brow_shape(s, PP, J, M, dict())[0] * fd)
    print('masks', tot // 1024, 'KB')
def relief(S, P, N, J, b, n, w, body, seed):
    """The drawing part of relief() in skins.py, for a lean man of any age: grooves between muscles, veins, lines in the face, and the mesh's own ridges."""
    src = open(S.__file__).read(); a = src.index('    lean = np.clip(1.25'); z = src.index("    G = np.clip(G, 0, 1.4) * lean * body"); import textwrap
    env = dict(vars(S), P=P, N=N, J=J, b=b, n=n, w=w, body=body, sid='x', ph=dict(fat=.114, muscle=.9)); S.AGE['x'] = 40; exec(textwrap.dedent(src[a:z]).replace("sum(map(ord, sid)) % 97", str(seed)), env); return np.clip(env['G'], 0, 1.4) * env['lean'] * body, env['V'], env['F'], env['h'], env['M']

# ------------------------------------------------------------------ tattoos
def ink():
    """Sixteen drawings of our own, four by four on one sheet: lines, leaves, waves and stars worked out from formulas, no lettering, nothing borrowed from a culture that owns its marks.
    Those in WRAP join up left and right, to go round an arm or a leg. The first square is empty."""
    from PIL import Image; T = 1024; y, x = (np.mgrid[0:T, 0:T] + .5) / T; u, v = x * 2 - 1, y * 2 - 1; r = np.hypot(u, v); th = np.arctan2(v, u); pi = np.pi; frac = lambda a: a - np.floor(a); st = lambda a, b, q: (lambda t: t * t * (3 - 2 * t))(np.clip((q - a) / (b - a), 0, 1)); line = lambda d, w: st(w, w * .7, np.abs(d)); fill = lambda d, w=.004: st(w, -w, d); tri = lambda q: np.abs(frac(q) - .5) * 2; box = lambda a, b, p, q: fill(np.maximum(np.abs(p) - a, np.abs(q) - b)); M_ = np.maximum
    rot = lambda a, p=u, q=v: (p * np.cos(a) - q * np.sin(a), p * np.sin(a) + q * np.cos(a)); seg = lambda ax, ay, bx, by: (lambda t: np.hypot(u - ax - (bx - ax) * t, v - ay - (by - ay) * t))(np.clip(((u - ax) * (bx - ax) + (v - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1)); fade = st(1., .93, np.abs(v)); out = [np.zeros((T, T))]
    # 1 lattice (wrap): diamonds and squares, each cell different
    a, b = x * 6, y * 6; ca, cb = np.floor(a), np.floor(b); fa, fb = frac(a) - .5, frac(b) - .5; k = (ca * 7 + cb * 3) % 5; dia = np.abs(fa) + np.abs(fb); out.append(np.where(k < 2, line(dia - .42, .045), np.where(k < 3, fill(dia - .30, .01), np.where(k < 4, line(M_(np.abs(fa), np.abs(fb)) - .33, .045), M_(line(fa - fb, .05), line(fa + fb, .05)) * (np.abs(fa) < .42) * (np.abs(fb) < .42)))) * fade)
    # 2 bands (wrap)
    out.append(np.max([line(v - c, w) for c, w in ((-.62, .10), (-.42, .025), (.40, .025), (.62, .12))] + [fill(np.abs(v) - .22 + .20 * tri(x * 8), .008) * (1 - fill(np.abs(v) - .11 + .20 * tri(x * 8), .008))], 0))
    # 3 teeth (wrap)
    out.append(np.max([line(v - .52, .022), line(v + .52, .022), fill(np.abs(v + .02) - .44 * tri(x * 7) + .02, .008) * (1 - fill(np.abs(v + .02) - .44 * tri(x * 7) + .17, .008))], 0))
    # 4 swell (wrap): waves rolling one way
    w4 = np.zeros((T, T))
    for i in range(6): c = -.78 + i * .30; w4 = M_(w4, line(v - c - .085 * np.sin(2 * pi * (x * 3 + i * .37)) - .030 * np.sin(2 * pi * (x * 6 + i * .9)), .040 if i % 2 else .022)); q = frac(x * 3 + i * .37 - .05) - .5; w4 = M_(w4, fill(np.hypot(q / 1.5, v - c + .13) - .030, .006) * (i % 2 == 0))
    out.append(w4 * fade)
    # 5 vine: a stem with leaves
    cx = lambda s: .20 * np.sin(s * 4.4); g = line(u - cx(v), .020 - .008 * y) * (np.abs(v) < .95)
    for i in range(13): s = -.86 + i * .14; e = 1 if i % 2 else -1; p, q = u - cx(s), v - s; L = .40 + .10 * np.sin(i * 1.7); a = p * e * np.cos(.62) - q * np.sin(.62); b = p * e * np.sin(.62) + q * np.cos(.62); t = a / L; wid = .105 * np.sin(pi * np.clip(t, 0, 1)) ** .8 * (1 - .3 * t); on = (t > 0) & (t < 1); g = np.max([g, line(np.abs(b) - wid, .013) * on, line(b, .008) * on * (t < .92), line(frac(t * 6 + np.abs(b) * 5) - .5, .10) * (np.abs(b) < wid) * on * .75], 0)
    out.append(g)
    # 6 ripples
    out.append(np.max([line(r - (.12 + i * .145) - .016 * np.sin(th * (5 + i) + i), .030 if i % 2 == 0 else .013) for i in range(6)], 0))
    # 7 sun
    ray = tri(th * 12 / (2 * pi)); out.append(np.max([line(r - .30, .022), line(r - .38, .010), fill(r - .13, .006), fill(.42 - r, .006) * fill(r - .93 + .50 * ray, .010) * (1 - fill(.50 - r, .006) * fill(r - .74 + .50 * ray, .010) * (np.floor(th * 12 / (2 * pi)) % 2 == 0))], 0))
    # 8 north star
    def star(n, R1, R2, off=0): a = (th + off + pi / n) % (2 * pi / n) - pi / n; k = np.cos(pi / n) ; e = R1 * R2 * np.sin(pi / n) / (R2 * np.sin(np.abs(a)) + 0 * a + (R1 - R2 * k) * 0 + 1e-9); A = np.array([R1, 0]); Bx, By = R2 * np.cos(pi / n), R2 * np.sin(pi / n); px, py = r * np.cos(a), np.abs(r * np.sin(a)); return (By * (px - R1) - (Bx - R1) * py) / np.hypot(By, Bx - R1), a
    d1, a1 = star(4, .94, .17); d2, _ = star(4, .55, .15, pi / 4); half = np.where(a1 > 0, 1., 0.); out.append(np.max([line(d1, .010), fill(d1 + .012, .004) * half, line(d2, .009) * (d1 > 0), line(r - .66, .009) * (d1 > .01) * (tri(th * 48 / (2 * pi)) > .35), line(r - .72, .007) * (d1 > .01)], 0))
    # 9 ridge line: mountains with their slopes hatched
    peaks = [(-.62, .16, .42), (-.12, -.42, .62), (.48, -.08, .50)]; g = np.zeros((T, T)); cover = np.zeros((T, T))
    for px_, py_, wd in sorted(peaks, key=lambda p: -p[1]):
        e = v - (py_ + np.abs(u - px_) * 1.25 + .035 * tri(u * 5 + px_)); ins = (e > 0) & (v < .50); g = np.where(ins, 0, g); g = M_(g, line(e, .016) * (v < .50)); g = M_(g, line(frac((u - px_) * 9 + v * 3.5) - .5, .11) * ins * (u > px_ + .02 + .05 * np.sin(v * 17)) * st(.62, .1, e))
    out.append(np.max([g, line(v - .52, .014) * (np.abs(u) < .95), line(v - .60, .008) * (np.abs(u) < .7), line(np.hypot(u - .55, v + .62) - .15, .013)], 0))
    # 10 wings
    g = np.zeros((T, T))
    for i in range(9): s = i / 8; a0 = -.25 + 1.15 * s; L = .92 - .40 * s; p, q = np.abs(u) - .05, v + .28 - .10 * s; a = p * np.cos(a0) + q * np.sin(a0); b = -p * np.sin(a0) + q * np.cos(a0) + .16 * (a / L) ** 2; t = a / L; wid = .070 * np.sin(pi * np.clip(t * .93 + .05, 0, 1)) ** .6; on = (t > 0) & (t < 1); ins = (np.abs(b) < wid) & on; g = np.where(ins, 0, g); g = np.max([g, line(np.abs(b) - wid, .011) * on, line(b, .006) * on * (t < .9), line(frac(t * 9 - np.abs(b) * 7) - .5, .12) * ins * (t > .35) * .8], 0)
    out.append(g)
    # 11 knot: three loops that go over and under
    pa = np.linspace(0, 2 * pi, 900); K = np.stack([(np.sin(pa) + 2 * np.sin(2 * pa)) * .30, (np.cos(pa) - 2 * np.cos(2 * pa)) * .30], 1); z = np.sin(3 * pa); best = np.full((T, T), 9.); top = np.full((T, T), -9.); g = np.zeros((T, T))
    for i in np.argsort(z): d = (u - K[i, 0]) ** 2 + (v - K[i, 1]) ** 2; near = d < .115 ** 2; dd = np.sqrt(d[near]); g[near] = np.where(dd < .105, 0, g[near]) if False else g[near]; best[near] = np.where((z[i] > top[near] + .5) & (dd < .11), dd, np.minimum(best[near], dd)); top[near] = np.where(dd < .11, np.maximum(top[near], z[i]), top[near])
    out.append(np.max([line(best - .072, .015), line(best, .012)], 0))
    # 12 feather
    c = .10 * np.sin(v * 2.2); p = u - c; wid = .23 * np.clip(np.sin(pi * np.clip((v + .95) / 1.62, 0, 1)), 0, 1) ** .55 * (1 + .10 * np.sign(p) * np.sin(v * 23)); on = (v > -.95) & (v < .67); barb = line(frac(v * 13 + np.abs(p) * 11) - .5, .16) * (np.abs(p) < wid) * on; split = fill(np.abs(v - .18 - np.abs(p) * .8) - .022, .004) * (p > 0) + fill(np.abs(v + .22 - np.abs(p) * .8) - .018, .004) * (p < 0); out.append(np.max([barb * (1 - np.clip(split, 0, 1)), line(np.abs(p) - wid, .009) * on * (1 - np.clip(split, 0, 1)), line(p, .014) * (v > -.8) * (v < .95)], 0))
    # 13 round of dots
    g = fill(r - .07, .005)
    for i, (R, n, s) in enumerate(((.17, 8, .024), (.28, 12, .030), (.41, 16, .036), (.56, 20, .030), (.70, 24, .040), (.86, 32, .022))): a = (th + (i % 2) * pi / n) % (2 * pi / n) - pi / n; g = M_(g, fill(np.hypot(r - R, a * R) - s, .004) * (1 - fill(np.hypot(r - R, a * R) - s * .5, .004) * (i % 2)))
    out.append(np.max([g, line(r - .345, .007), line(r - .78, .009)], 0))
    # 14 scales (wrap)
    g = np.zeros((T, T))
    for i in range(12): cy = -1.05 + i * .17; q = frac(x * 7 + (i % 2) * .5) - .5; R = np.hypot(q * 2 / 7 * 1.05, v - cy); ins = (R < .165) & (v > cy - .02); g = np.where(ins, np.max([line(R - .152, .012), line(R - .105, .007) * .9, fill(.05 - np.abs(v - cy - .02), .01) * (np.abs(q) < .04)], 0), g)
    out.append(g * fade)
    # 15 bramble (wrap)
    g = np.zeros((T, T))
    for i, (ph, am, w_) in enumerate(((0, .34, .026), (.5, .34, .026), (.25, .16, .014))): yy = am * np.sin(2 * pi * (x * 2 + ph)); g = M_(g, line((v - yy) / np.hypot(1, am * 2 * pi * np.cos(2 * pi * (x * 2 + ph)) * .5 * 2), w_)); q = frac(x * 12 + ph) - .5; e = np.where(np.floor(x * 12 + ph) % 2 > 0, 1, -1); g = M_(g, fill(np.abs(q) - .20 * np.clip(1 - (v - yy) * e / .15, 0, 1), .02) * ((v - yy) * e > 0) * ((v - yy) * e < .15))
    out.append(g)
    sheet = Image.new('L', (2048, 2048))
    for i, o in enumerate(out): sheet.paste(Image.fromarray((np.clip(o, 0, 1) * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS), (i % 4 * 512, i // 4 * 512))
    sheet.save(f'{OUT}/ink.webp', quality=52, method=6); sheet.save('/tmp/creator/ink.png'); print('ink', os.path.getsize(f'{OUT}/ink.webp') // 1024, 'KB')

if __name__ == '__main__':
    what = sys.argv[1:] or ['shape', 'kit', 'crew', 'hair', 'skin', 'masks', 'ink']; meta = json.load(open(f'{OUT}/creator.json')) if os.path.exists(f'{OUT}/creator.json') else {}
    if 'shape' in what: shape()
    if 'kit' in what: meta['kit'] = garments()
    if 'hair' in what: meta['hair'] = growth()
    if 'crew' in what: meta['crew'] = crew()
    if 'skin' in what: layers()
    if 'masks' in what: masks()
    if 'ink' in what: ink()
    json.dump(meta, open(f'{OUT}/creator.json', 'w'), separators=(',', ':'))
