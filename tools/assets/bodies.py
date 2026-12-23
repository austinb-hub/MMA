"""Stage 1: MakeHuman base mesh + morphs -> one shared topology and nine bodies in the runtime rig.
usage: python3 tools/assets/bodies.py   (writes public/assets/bodies)"""
import json, os, re, subprocess, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh
from shapes import SHAPES
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
OUT = f'{ROOT}/public/assets/bodies'
TMP = os.environ.get('HEADKICKED_TMP', '/tmp')  # scratch files that skins.py and kit.py read
NB = 13380  # body vertices come first in the base mesh

# ---------------------------------------------------------------- runtime rig: name, parent, MakeHuman joint it pivots on
RIG = [('hips', None, None), ('spine1', 'hips', 'spine05'), ('spine2', 'spine1', 'spine04'), ('spine3', 'spine2', 'spine03'), ('chest', 'spine3', 'spine02'),
       ('upper', 'chest', 'spine01'), ('neck', 'upper', 'neck01'), ('head', 'neck', 'neck03'), ('jaw', 'head', 'jaw')]
for s in 'LR':
    RIG += [(f'eye{s}', 'head', f'eye.{s}'),
            (f'clav{s}', 'upper', f'clavicle.{s}'), (f'delt{s}', f'clav{s}', f'upperarm01.{s}'), (f'uarm{s}', f'clav{s}', f'upperarm01.{s}'), (f'uarmT{s}', f'uarm{s}', f'upperarm02.{s}'),
            (f'farm{s}', f'uarm{s}', f'lowerarm01.{s}'), (f'farmT{s}', f'farm{s}', f'lowerarm02.{s}'), (f'hand{s}', f'farm{s}', f'wrist.{s}')]
    for f in range(1, 6):
        for k in range(1, 4): RIG.append((f'f{f}{k}{s}', f'hand{s}' if k == 1 else f'f{f}{k-1}{s}', f'finger{f}-{k}.{s}'))
    RIG += [(f'glute{s}', 'hips', f'upperleg01.{s}'), (f'thigh{s}', 'hips', f'upperleg01.{s}'), (f'shin{s}', f'thigh{s}', f'lowerleg01.{s}'), (f'foot{s}', f'shin{s}', f'foot.{s}'), (f'toe{s}', f'foot{s}', f'toe2-1.{s}')]
NAMES = [r[0] for r in RIG]; ID = {n: i for i, n in enumerate(NAMES)}

def bone_map(b):
    """MakeHuman bone -> [(runtime bone, share)]"""
    if b == 'root' or b.startswith('pelvis'): return [('hips', 1)]
    if b.startswith('spine') or b.startswith('breast'):
        return [({'spine05': 'spine1', 'spine04': 'spine2', 'spine03': 'spine3', 'spine01': 'upper'}.get(b, 'chest'), 1)]
    if b == 'neck01': return [('neck', 1)]
    if b == 'neck02': return [('neck', .55), ('head', .45)]
    if b == 'neck03': return [('head', 1)]
    m = re.match(r'(.+)\.([LR])$', b); stem, s = (m[1], m[2]) if m else (b, '')
    if stem == 'eye': return [('eye' + s, 1)]
    if stem in ('jaw', 'special04') or stem.startswith('tongue') or stem in ('oris01', 'oris02', 'oris06', 'oris07') and stem != 'oris06': return [('jaw', 1)]
    if stem == 'oris06' and s: return [('jaw', 1)]
    if stem == 'clavicle': return [('clav' + s, 1)]
    if stem == 'shoulder01': return [('delt' + s, 1)]
    if stem == 'upperarm01': return [('uarm' + s, 1)]
    if stem == 'upperarm02': return [('uarmT' + s, 1)]
    if stem == 'lowerarm01': return [('farm' + s, 1)]
    if stem == 'lowerarm02': return [('farmT' + s, 1)]
    if stem == 'wrist' or stem.startswith('metacarpal'): return [('hand' + s, 1)]
    if stem.startswith('finger'): return [(f'f{stem[6]}{stem[8]}{s}', 1)]
    if stem == 'upperleg01': return [('glute' + s, .5), ('thigh' + s, .5)]
    if stem == 'upperleg02': return [('thigh' + s, 1)]
    if stem.startswith('lowerleg'): return [('shin' + s, 1)]
    if stem == 'foot': return [('foot' + s, 1)]
    if stem.startswith('toe'): return [('toe' + s, 1)]
    return [('head', 1)]

def weights():
    W = np.zeros((19158, len(RIG)))
    for b, rows in mh.skeleton()[1].items():
        r = np.array(rows)
        if len(r):
            for n, k in bone_map(b): np.add.at(W[:, ID[n]], r[:, 0].astype(int), r[:, 1] * k)
    # joint cubes carry no weights: pin each to its own bone so shape edits move the skeleton with the skin
    sk = mh.skeleton()[0]
    for b, B in sk['bones'].items():
        if '.' not in b or not b.startswith(('finger', 'wrist', 'lowerarm', 'upperarm')): continue
        t = max(bone_map(b), key=lambda x: x[1])[0]
        for e in ('tail', 'head'):
            i = [j for j in sk['joints'][B[e]] if j >= NB]
            if i and (e == 'head' or b.startswith('finger') and b[8] == '3'): W[i] = 0; W[i, ID[t]] = 1
    return W / np.maximum(W.sum(1, keepdims=True), 1e-9)

WEIGHTS = weights()

def even(W, v, quads, it=26, wide=.20):
    """Skin weights for drawing. Folding MakeHuman's rig into ours leaves steps between collarbone, neck, deltoid and arm, and a raised
    arm then breaks the skin into facets there. Even them out round each shoulder; elsewhere they stay as they were. 26 passes over 20 cm measured best of four settings: more of either folds the armpit."""
    q = quads[:, :, 0]; e = np.concatenate([q[:, [i, (i + 1) % 4]] for i in range(4)]); e = np.unique(np.sort(e, 1), axis=0); e = np.concatenate([e, e[:, ::-1]]); n = np.bincount(e[:, 0], minlength=NB); b = v[:NB]; m = np.zeros(NB); size = np.ptp(b[:, 1]) / 1.8  # the base mesh is in decimetres
    for s in 'LR': sh, cl = mh.joint(v, f'upperarm01.{s}'), mh.joint(v, f'clavicle.{s}'); d = cl - sh; t = np.clip((b - sh) @ d / (d @ d), 0, 1); r = np.linalg.norm(b - sh - t[:, None] * d, axis=1); m = np.maximum(m, np.clip((wide - r / size) / .07, 0, 1))
    m *= 1 - W[:NB][:, [ID[x] for x in ('head', 'jaw')]].sum(1); o = W.copy(); X = W[:NB].copy()
    # below the armpit the flank belongs to the trunk: left tied to the arm it is lifted into a wing when the arm goes up
    for s in 'LR':
        sh, el = mh.joint(v, f'upperarm01.{s}'), mh.joint(v, f'lowerarm01.{s}'); d = el - sh; t = np.clip((b - sh) @ d / (d @ d), 0, 1); r = np.linalg.norm(b - sh - t[:, None] * d, axis=1) / size; low = np.clip((sh[1] - b[:, 1]) / size / .06, 0, 1); q = np.clip((r - .070) / .035, 0, 1); q = q * q * (3 - 2 * q) * low
        arm = [ID[x + s] for x in ('uarm', 'uarmT', 'delt')]; gone = (X[:, arm] * q[:, None]).sum(1); X[:, arm] *= 1 - q[:, None]; core = [ID[x] for x in ('chest', 'upper')]; k = X[:, core] + 1e-3; X[:, core] += gone[:, None] * k / k.sum(1, keepdims=True)
    for _ in range(it): a = np.zeros_like(X); np.add.at(a, e[:, 0], X[e[:, 1]]); X = X * (1 - .6 * m[:, None]) + (a / np.maximum(n, 1)[:, None]) * .6 * m[:, None]
    o[:NB] = X / X.sum(1, keepdims=True); return o

def ease(W, v, quads):
    """The hinges. MakeHuman hands a limb over from one bone to the next within two or three centimetres, so a folded elbow or knee shows a step in front and a nick behind, and a raised thigh a hard fold in the
    groin. Spread each hand-over along the limb to about the length that skin and tendons take. Trunk, hands and feet keep their weights; (joint, reach in metres, passes)."""
    q = quads[:, :, 0]; e = np.concatenate([q[:, [i, (i + 1) % 4]] for i in range(4)]); e = np.unique(np.sort(e, 1), axis=0); e = np.concatenate([e, e[:, ::-1]]); n = np.maximum(np.bincount(e[:, 0], minlength=NB), 1); b = v[:NB]; size = np.ptp(b[:, 1]) / 1.8; o = W.copy(); X = W[:NB].copy()
    for name, reach, it in (('lowerarm01', .085, 9), ('lowerleg01', .125, 14), ('upperleg01', .15, 9), ('foot', .07, 4)):
        m = np.zeros(NB)
        for s in 'LR': r = np.linalg.norm(b - mh.joint(v, f'{name}.{s}'), axis=1) / size; t = np.clip((reach - r) / (.45 * reach), 0, 1); m = np.maximum(m, t * t * (3 - 2 * t))
        for _ in range(it): a = np.zeros_like(X); np.add.at(a, e[:, 0], X[e[:, 1]]); X = X * (1 - .6 * m[:, None]) + (a / n[:, None]) * .6 * m[:, None]
    o[:NB] = X / X.sum(1, keepdims=True); return o

def top4(W):
    i = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, i, 1); w /= w.sum(1, keepdims=True)
    q = np.floor(w * 255 + .5).astype(int); q[:, 0] += 255 - q.sum(1)
    return i.astype(np.uint8), np.clip(q, 0, 255).astype(np.uint8)

def joints(v):
    J = np.array([(mh.joint(v, 'upperleg01.L') + mh.joint(v, 'upperleg01.R')) / 2 if m is None else mh.joint(v, m) for _, _, m in RIG])
    for s in 'LR':  # toes hinge at the ball of the foot, not at one toe
        J[ID['toe' + s]] = (mh.joint(v, f'toe1-1.{s}') + mh.joint(v, f'toe4-1.{s}')) / 2
    return J

def roster():
    """Physique and look straight from the game data, so there is one source of truth."""
    js = "import('./src/data/roster.ts').then(m=>console.log(JSON.stringify(m.ROSTER.map(f=>({id:f.id,p:f.physique,l:f.look})))))"
    return {f['id']: f for f in json.loads(subprocess.run(['npx', 'tsx', '-e', js], cwd=ROOT, capture_output=True, text=True, check=True).stdout)}

def stretch_arms(v, k, W):
    """MakeHuman has no arm-length slider: scale the arm bones along themselves by k and carry the hand, blended by skin weight."""
    out = v.copy()
    for s in 'LR':
        sh, el, wr = (mh.joint(v, f'{b}.{s}') for b in ('upperarm01', 'lowerarm01', 'wrist'))
        du, df = (el - sh) / np.linalg.norm(el - sh), (wr - el) / np.linalg.norm(wr - el)
        eu, ef = (k - 1) * (el - sh), (k - 1) * (wr - el)
        wu = W[:, ID['uarm' + s]] + W[:, ID['uarmT' + s]]; wf = W[:, ID['farm' + s]] + W[:, ID['farmT' + s]]
        wh = W[:, ID['hand' + s]] + sum(W[:, ID[f'f{f}{j}{s}']] for f in range(1, 6) for j in range(1, 4))
        out += wu[:, None] * ((k - 1) * np.clip((v - sh) @ du, 0, None)[:, None] * du) + wf[:, None] * (eu + (k - 1) * ((v - el) @ df)[:, None] * df) + wh[:, None] * (eu + ef)
    return out

def shape(sid, S, phys, eth, hgt, ideal, uleg, lleg, arm):
    v = mh.macro(eth, S['old'], S['mus'], S['wt'], hgt, ideal)
    mh.pair(v, 'torso/torso-vshape', S['vshape']); mh.pair(v, 'torso/torso-muscle-dorsi', S['dorsi']); mh.pair(v, 'torso/torso-muscle-pectoral', S['pec'])
    mh.pair(v, 'neck/neck-scale-horiz', S['neck']); mh.pair(v, 'neck/neck-scale-depth', S['neck'] * .7); mh.pair(v, 'neck/neck-back-scale-depth', max(0, S['neck']) * .5)
    mh.pair(v, 'stomach/stomach-tone', S['tone'])
    mh.pair(v, 'armslegs/upperlegs-height', uleg); mh.pair(v, 'armslegs/lowerlegs-height', lleg)
    for stem, k in S['build']: mh.both(v, 'armslegs', stem, k)
    for stem, k in S.get('trunk', []): mh.pair(v, stem, k)
    for stem, k, suf in S['face']:
        if suf is None: mh.add(v, stem, k)
        else: mh.pair(v, stem, k, *suf)
    for folder, stem, k, suf in S['sides']: mh.both(v, folder, stem, k, *suf)
    for n, k in S['asym']: mh.add(v, f'asym/{n}', k)
    return stretch_arms(v, 1 + arm, WEIGHTS)

def measure(v):
    b = v[:NB]; h = b[:, 1].max() - b[:, 1].min()
    g = lambda n: mh.joint(v, n)
    leg = (g('upperleg01.L')[1] - b[:, 1].min()) / h
    d = lambda p, q: np.linalg.norm(p - q)
    arm = d(g('upperarm01.L'), g('lowerarm01.L')) + d(g('lowerarm01.L'), g('wrist.L')) + d(g('wrist.L'), g('finger3-1.L')) + d(g('finger3-1.L'), mh.joint(v, 'finger3-3.L', 'tail'))
    return h, leg, (2 * arm + 2 * g('upperarm01.L')[0]) / h

def fit(sid, S, f):
    eth = S.get('ethnicity') or f['l']['ethnicity']; p = f['p'] if f else None
    H = S.get('height') or p['heightM']
    legT = .518 + ((S.get('leg') or p['legM'] / H) - .553) * .9; reachT = (S.get('reach') or p['reachM'] / H) + .045  # joint-chain length runs ~4.5% of height over a measured arm span
    hgt = float(np.clip((H - 1.80) / .25, -.8, .8)); x = np.zeros(2)  # leg slider, arm slider
    run = lambda x: shape(sid, S, p, eth, hgt, S['ideal'], x[0], x[0] * .8, x[1])
    for _ in range(4):
        m = np.array(measure(run(x))[1:]); e = np.array([legT, reachT]) - m
        G = np.array([(np.array(measure(run(x + d))[1:]) - m) / .1 for d in (np.array([.1, 0]), np.array([0, .1]))]).T
        x = np.clip(x + np.linalg.solve(G, e), [-1.6, -.25], [1.6, .25])
    v = run(x); h, leg, reach = measure(v)
    v = v * (H / h); v[:, 1] -= v[:NB, 1].min(); v[:, 2] -= mh.joint(v, 'upperleg01.L')[2]
    print(f'{sid:11s} H {H:.2f} leg {leg:.3f}/{legT:.3f} reach {reach:.3f}/{reachT:.3f} sliders {x.round(2)}')
    return v

def neighbours():
    q = mh.base()[2]['body'][:, :, 0]; from scipy.sparse import coo_matrix
    a = np.concatenate([q[:, i] for i in range(4)]); b = np.concatenate([q[:, (i + 1) % 4] for i in range(4)])
    M = coo_matrix((np.ones(len(a) * 2), (np.concatenate([a, b]), np.concatenate([b, a]))), shape=(NB, NB)).tocsr(); M.data[:] = 1
    return M, 1 / np.asarray(M.sum(1)).ravel()

def define(v, amount):
    """Muscle definition: exaggerate the difference between the skin and a smoothed copy of itself. Hands, feet and head stay as sculpted."""
    M, inv = neighbours(); s = v[:NB].copy()
    for _ in range(10): s = .5 * s + .5 * (M @ s) * inv[:, None]
    keep = np.ones(NB)
    for n in NAMES:
        if n.startswith(('hand', 'f1', 'f2', 'f3', 'f4', 'f5', 'foot', 'toe', 'head', 'jaw', 'eye')): keep -= WEIGHTS[:NB, ID[n]]
    k = np.clip(keep, 0, 1)
    for _ in range(4): k = .5 * k + .5 * (M @ k) * inv
    d = v[:NB] - s; l = np.linalg.norm(d, axis=1); d *= np.minimum(1, .006 / np.maximum(l, 1e-9))[:, None]  # creases only, never spikes
    v[:NB] += d * (amount * k)[:, None]; return v

def head_size(v, H, k=1.):
    """Head height as a share of the man's. The macro morphs grow heads with muscle and weight until a heavyweight looks like a statue; real heads differ by a few per cent.
    Everything on the head shrinks about its own joint, so no joint below the jaw moves."""
    b = v[:NB]; top = b[:, 1].max(); e = mh.joint(v, 'eye.L'); m = (np.abs(b[:, 0]) < .02) & (b[:, 2] > e[2] - .02) & (b[:, 1] > top - .29); h = top - b[m, 1].min(); want = (.130 * H + .003) * k; f = np.clip(want / h, .88, 1.04)
    w = (WEIGHTS[:, [ID[x] for x in ('head', 'jaw', 'eyeL', 'eyeR')]].sum(1))[:, None]; w = w * w * (3 - 2 * w); c = mh.joint(v, 'neck03'); n = np.nonzero(WEIGHTS.sum(1) == 0)[0]; w[n] = (v[n, 1] > c[1] + .02)[:, None]  # eyeballs, teeth and tongue carry no weights of their own
    out = v + (c + (v - c) * f - v) * w; print(f'            head {h * 1000:.0f} -> {(out[:NB, 1].max() - (out[:NB][m, 1]).min()) * 1000:.0f} mm'); return out

def vault(v, S):
    """The skull above brow and ears as an egg: widest behind the ears, highest behind the middle, the back of the head curving out over the neck. The square-head morphs leave it flat
    on top and MakeHuman's own is flat behind. sk = (crown height, back of the head, width behind, how far to go) per man, so that no two outlines are the same."""
    crown, back, wide, k = S.get('skull', (0, 0, 0, .85)); b = v[:NB]; n0 = mh.joint(v, 'eye.L'); ey = n0[1]; hd = WEIGHTS[:NB, ID['head']]; m = hd > .55; q = b[m]
    ring = q[np.abs(q[:, 1] - (ey + .045)) < .014]; zf, zb = ring[:, 2].max(), ring[:, 2].min(); zc = zf - .56 * (zf - zb); c = np.array([0, ey + .030, zc]); H = q[:, 1].max() - c[1] + .003 + crown; a = np.quantile(np.abs(ring[:, 0]), .97) + .001 + wide; lf, lb = zf - zc, zc - zb + .006 + back
    d = q - c; az = np.arctan2(np.abs(d[:, 0]), d[:, 2]); r = np.linalg.norm(d, axis=1); u = d / r[:, None]
    # the egg: narrower in front, longer behind; the lower half of the back tucks in toward the neck
    sx = a * (1 - .07 * np.clip(u[:, 2], 0, 1)); sz = np.where(u[:, 2] > 0, lf, lb); sy = np.where(u[:, 1] > 0, H, .105); p = 2.15; R = (np.abs(u[:, 0] / sx) ** p + np.abs(u[:, 1] / sy) ** p + np.abs(u[:, 2] / sz) ** p) ** (-1 / p)
    # leave the face, the ears and the neck as they are
    el = np.arcsin(np.clip(u[:, 1], -1, 1)); low = np.interp(az, [0, .7, 1.1, 1.45, 1.75, 2.1, 2.6, 3.15], [.30, .30, .22, .22, .16, -.22, -.62, -.70]); w = np.clip((el - low) / .34, 0, 1); w = w * w * (3 - 2 * w) * k * np.clip((hd[m] - .55) / .3, 0, 1)
    b[m] = q + u * ((np.clip(R, r - .03, r + .03) - r) * w)[:, None]; M, inv = neighbours(); f = np.zeros(NB); f[m] = np.minimum(1, w * 1.2)
    for _ in range(3): b[:] = b * (1 - .5 * f[:, None]) + (M @ b) * inv[:, None] * (.5 * f[:, None])
    v[:NB] = b; return v

def traps(v, k):
    """Trained upper trapezius: fills the angle between neck and shoulder, which MakeHuman leaves hollow even at full muscle."""
    b = v[:NB]; n = mh.vnormals(b, mh.base()[2]['body'][:, :, 0]); nk, sh = mh.joint(v, 'neck01'), mh.joint(v, 'upperarm01.L')
    for e in (1, -1):
        c = np.array([e * sh[0] * .40, nk[1] * .42 + sh[1] * .58 + .035, nk[2] - .03]); d = (b - c) / [.062, .042, .045]; v[:NB] = b = b + n * (k * np.exp(-(d ** 2).sum(1)))[:, None]
    return v

def delts(v, k=.55, out=.009):
    """The cap of the shoulder. MakeHuman's skin runs level from the neck to the tip of the shoulder blade, turns a corner there and drops straight down the arm: two flats and an edge. Smooth that corner and
    the notch behind it, and give the outer deltoid the curve it has on a trained man."""
    b = v[:NB].copy(); M, inv = neighbours()
    for s, e in (('L', 1), ('R', -1)):
        sh, el = mh.joint(v, f'upperarm01.{s}'), mh.joint(v, f'lowerarm01.{s}'); u = (el - sh) / np.linalg.norm(el - sh); r = b - sh; top = np.exp(-((b - sh - np.array([0, .045, 0])) / [.075, .06, .085]) ** 2 @ np.ones(3)); m = (k * np.clip(1.6 * top - .08, 0, 1))[:, None]; s0 = b.copy()
        for _ in range(18): b = b * (1 - m) + (M @ b) * inv[:, None] * m
        n = mh.vnormals(b, mh.base()[2]['body'][:, :, 0]); a = r @ u; side = n @ np.array([e * .8, .35, 0]) / .873; w = np.exp(-((a - .055) / .055) ** 2) * np.clip(side + .35, 0, 1) * np.exp(-(np.linalg.norm(r - a[:, None] * u, axis=1) / .10) ** 4)
        b += n * (out * w + .55 * np.clip(np.einsum('ij,ij->i', s0 - b, n), 0, .006) * (top > .2))[:, None]
    d = b - v[:NB]; l = np.linalg.norm(d, axis=1); v[:NB] += d * np.minimum(1, .016 / np.maximum(l, 1e-9))[:, None]; return v

def cauliflower(v, k, seed):
    """Swollen, blurred ear: pull the outer ear toward its own low-frequency shape and push it outward in lumps."""
    if k < .1: return v
    from scipy.spatial import cKDTree
    q = mh.base()[2]['body'][:, :, 0]
    for s, e in (('l', 1), ('r', -1)):
        idx = np.unique(np.concatenate([mh.target(f'ears/{s}-ear-scale-incr')[0], mh.target(f'ears/{s}-ear-wing-incr')[0]])); idx = idx[idx < NB]
        p = v[idx]; c = p.mean(0)
        amount = k * (1.0 if e > 0 else .75)
        d, n = cKDTree(p).query(p, 14); sm = p[n].mean(1)
        out = p[:, 0] * e; free = np.clip((out - np.quantile(out, .25)) / (np.ptp(out) * .5), 0, 1)[:, None]
        rng = np.random.default_rng(seed); lump = np.zeros(len(idx))
        for _ in range(7):
            o = p[rng.integers(len(idx))]; lump += np.exp(-((p - o) ** 2).sum(1) / .009 ** 2) * rng.uniform(.4, 1)
        nrm = mh.vnormals(v, q)[idx]
        v[idx] = p + free * amount * ((sm - p) * .95 + nrm * (.0016 + .0036 * lump[:, None]))
    return v

def anchors(v, J, W):
    """Named skin points: march from a point inside the body outward and take the furthest skin near that line. Stored relative to the bone's joint."""
    b = v[:NB]; dom = W[:NB]
    def hit(bones, c, d, rad=.022):
        d = np.array(d, float); d /= np.linalg.norm(d); m = dom[:, [ID[x] for x in bones]].sum(1) > .35
        r = b[m] - c; t = r @ d; lat = np.linalg.norm(r - t[:, None] * d, axis=1); k = t[(lat < rad) & (t > 0)]
        return c + d * (k.max() if len(k) else .04)
    P = lambda n: J[ID[n]]; mid = lambda a, c, k=.5: a * (1 - k) + c * k; A = {}
    top = np.array([0, b[:, 1].max(), P('head')[2]])
    def put(n, bone, p): A[n] = [ID[bone], *(p - P(bone)).round(4).tolist()]
    face = mid(P('head'), top, .42); nk = mid(P('neck'), P('head'), .55)
    put('head', 'head', top); put('headBack', 'head', hit(['head'], face, [0, 0, -1])); put('neck', 'neck', nk); put('neckBack', 'neck', hit(['neck', 'head', 'upper'], nk, [0, 0, -1]))
    put('chin', 'jaw', hit(['jaw', 'head'], P('jaw') - [0, .03, 0], [0, -.45, 1], .03))
    c = mid(P('chest'), P('neck'), .62); put('chest', 'upper', hit(['chest', 'upper'], c, [0, 0, 1], .05)); put('upperBack', 'upper', hit(['chest', 'upper', 'clavL', 'clavR'], c, [0, 0, -1], .05))
    c = mid(P('spine2'), P('spine3'), .3); put('belly', 'spine2', hit(['spine1', 'spine2', 'spine3'], c, [0, 0, 1], .04)); put('lowerBack', 'spine2', hit(['spine1', 'spine2', 'spine3', 'hips'], c, [0, 0, -1], .04))
    put('pelvis', 'hips', hit(['hips', 'spine1'], P('hips') + [0, .05, 0], [0, 0, 1], .04)); put('tailbone', 'hips', hit(['hips', 'gluteL', 'gluteR'], P('hips') + [0, .02, 0], [0, 0, -1], .04))
    for s, e in (('L', 1), ('R', -1)):
        el, wr, kn, an = P('farm' + s), P('hand' + s), P('shin' + s), P('foot' + s); sh, hp = P('uarm' + s), P('thigh' + s)
        put('shoulder' + s, 'clav' + s, hit(['delt' + s, 'uarm' + s, 'clav' + s], sh, [e * .7, .7, 0], .03)); put('armpit' + s, 'upper', sh + [-e * .045, -.10, 0])
        put('bicep' + s, 'uarm' + s, hit(['uarm' + s, 'uarmT' + s], mid(sh, el, .55), [0, 0, 1], .025)); put('elbow' + s, 'uarm' + s, hit(['farm' + s, 'uarmT' + s], el, (el - sh) + (el - wr), .025))
        put('wrist' + s, 'farm' + s, wr); kd = mid(P('f31' + s), P('f41' + s)); fd = kd - wr; pn = np.cross(fd, P('f21' + s) - P('f51' + s)) * e; pn /= np.linalg.norm(pn)
        put('hand' + s, 'hand' + s, hit(['hand' + s, 'f31' + s, 'f41' + s], mid(wr, kd, .72), pn, .02))
        put('hip' + s, 'hips', hit(['hips', 'glute' + s, 'thigh' + s], hp + [0, .03, 0], [e, 0, 0], .03)); put('thigh' + s, 'thigh' + s, hit(['thigh' + s], mid(hp, kn, .5), [0, 0, 1], .03))
        put('knee' + s, 'shin' + s, hit(['thigh' + s, 'shin' + s], kn, [0, 0, 1], .03)); put('kneeBack' + s, 'thigh' + s, hit(['thigh' + s, 'shin' + s], kn, [0, 0, -1], .03))
        put('shin' + s, 'shin' + s, hit(['shin' + s], mid(kn, an, .45), [0, 0, 1], .03)); put('ankle' + s, 'shin' + s, an)
        put('foot' + s, 'foot' + s, hit(['foot' + s, 'toe' + s], mid(an, P('toe' + s), .55), [0, 1, .3], .03))
    return A

def capsules(v, J, W):
    """Collision volumes fitted to the skin: name, bone, end a, end b (relative to the bone's joint), radius."""
    b = v[:NB]; dom = W[:NB]; out = []; P = lambda n: J[ID[n]]
    T = ['hips', 'spine1', 'spine2', 'spine3', 'chest', 'upper', 'clavL', 'clavR', 'deltL', 'deltR', 'gluteL', 'gluteR']; tm = dom[:, [ID[x] for x in T]].sum(1) > .5
    def slab(name, bone, y, h=.03):
        q = b[tm & (np.abs(b[:, 1] - y) < h)]; core = q[np.abs(q[:, 0]) < .06]
        z0, z1 = np.quantile(core[:, 2], [.03, .97]); r = (z1 - z0) / 2; hw = np.quantile(np.abs(q[:, 0]), .97)
        k = max(hw - r, .01); c = np.array([0, y, (z0 + z1) / 2]) - P(bone); out.append([name, ID[bone], *(c - [k, 0, 0]).round(4).tolist(), *(c + [k, 0, 0]).round(4).tolist(), round(float(r), 4)])
    top = b[:, 1].max()
    slab('pelvis', 'hips', P('hips')[1] + .02); slab('belly', 'spine2', P('spine3')[1] - .02); slab('chest', 'chest', P('chest')[1] + (P('neck')[1] - P('chest')[1]) * .3); slab('shoulders', 'upper', P('uarmL')[1] - .045)
    def limb(name, bone, bones, a, c, need=.6):
        ax = c - a; L = np.linalg.norm(ax); ax /= L; m = dom[:, [ID[x] for x in bones]].sum(1) > need; r = b[m] - a; t = r @ ax
        rad = float(np.quantile(np.linalg.norm(r - t[:, None] * ax, axis=1)[(t > L * .15) & (t < L * .85)], .5))
        out.append([name, ID[bone], *(a - P(bone)).round(4).tolist(), *(c - P(bone)).round(4).tolist(), round(rad, 4)])
    m = dom[:, ID['head']] > .5; hc = np.array([0, top - .105, b[m, 2].mean()]); r = .5 * np.ptp(np.quantile(b[m & (b[:, 1] > top - .13), 0], [.01, .99]))
    out.append(['head', ID['head'], *(hc - P('head') + [0, .015, -.012]).round(4).tolist(), *(hc - P('head') + [0, -.05, .018]).round(4).tolist(), round(float(r) * 1.04, 4)])
    limb('neck', 'neck', ['neck'], P('neck'), P('head'), .3)
    for s in 'LR':
        limb('uarm' + s, 'uarm' + s, ['uarm' + s, 'uarmT' + s], P('uarm' + s), P('farm' + s)); limb('farm' + s, 'farm' + s, ['farm' + s, 'farmT' + s], P('farm' + s), P('hand' + s))
        kd = (P('f31' + s) + P('f41' + s)) / 2 - P('hand' + s); out.append(['hand' + s, ID['hand' + s], *(kd * .5).round(4).tolist(), *kd.round(4).tolist(), .036])
        limb('thigh' + s, 'thigh' + s, ['thigh' + s, 'glute' + s], P('thigh' + s), P('shin' + s)); limb('shin' + s, 'shin' + s, ['shin' + s], P('shin' + s), P('foot' + s))
        out.append(['foot' + s, ID['foot' + s], 0, -.038, -.02, *(P('toe' + s) + [0, .012, 0] - P('foot' + s)).round(4).tolist(), .036])
    return out

SPOTS = ['LeftEye', 'RightEye', 'Nose', 'Mouth', 'LeftCheek', 'RightCheek', 'Forehead', 'LeftEar', 'RightEar', 'LeftRibs', 'RightRibs', 'Liver', 'Solar', 'LeftThigh', 'RightThigh', 'LeftCalf', 'RightCalf', 'LeftForearm', 'RightForearm']
def spots(v, J, eye, quads, inv, uv):
    """Where each damage Spot is: bind position, atlas uv, and how the atlas moves per metre going down and going sideways (for drips and decal size)."""
    b = v[:NB]; n = mh.vnormals(b, quads); P = lambda x: J[ID[x]]; r = eye['L']['r']; out = []
    mo = mh.joint(v, 'jaw', 'tail'); nz = np.abs(b[:, 0]) < .012; nose = b[nz & (np.abs(b[:, 1] - (P('eyeL')[1] - .038)) < .012)]; nose = nose[np.argmax(nose[:, 2])]
    for s in SPOTS:
        e = -1 if s.startswith('Right') else 1; S = 'R' if e < 0 else 'L'
        if s.endswith('Eye'): p, d = P('eye' + S) + [e * .006, r * 1.35, .012], [0, 0, 1]
        elif s == 'Nose': p, d = nose + [0, .012, 0], [0, 0, 1]
        elif s == 'Mouth': p, d = np.array([.012, nose[1] - .034, nose[2] - .015]), [0, 0, 1]
        elif s.endswith('Cheek'): p, d = P('eye' + S) + [e * .016, -.034, 0], [e * .4, 0, 1]
        elif s == 'Forehead': p, d = np.array([.018, P('eyeL')[1] + .05, nose[2] - .02]), [0, 0, 1]
        elif s.endswith('Ear'): p, d = P('head') + [e * .09, .065, .02], [e, 0, 0]
        elif s.endswith('Ribs'): p, d = P('chest') + [e * .14, .07, .08], [e, 0, .4]
        elif s == 'Liver': p, d = P('spine3') + [-.09, .03, .15], [-.4, 0, 1]
        elif s == 'Solar': p, d = P('chest') + [0, .03, .2], [0, 0, 1]
        elif s.endswith('Thigh'): p, d = P('thigh' + S) * .5 + P('shin' + S) * .5 + [e * .07, 0, .03], [e, 0, .3]
        elif s.endswith('Calf'): p, d = P('shin' + S) * .62 + P('foot' + S) * .38 + [e * .05, 0, 0], [e, 0, 0]
        else: p, d = P('farm' + S) * .55 + P('hand' + S) * .45 + [e * .03, .03, 0], [e, .4, 0]
        d = np.array(d, float) / np.linalg.norm(d); c = np.linalg.norm(b - p, axis=1) + .05 * (n @ d < .2); i = int(np.argmin(c)); f, k = [int(x[0]) for x in np.nonzero(quads == i)]; ids, u = quads[f], uv[inv[f]]
        # atlas gradient on this face: solve uv = G * (position in the tangent plane)
        dn = np.array([0, -1., 0]); dn -= n[i] * (dn @ n[i]); dn = dn / max(np.linalg.norm(dn), 1e-6); sd = np.cross(dn, n[i]); A = np.stack([(b[ids] - b[i]) @ dn, (b[ids] - b[i]) @ sd], 1); G = np.linalg.lstsq(A, u - u[k], rcond=None)[0]
        out.append(dict(p=b[i].round(4).tolist(), n=n[i].round(3).tolist(), uv=u[k].round(5).tolist(), dn=G[0].round(4).tolist(), sd=G[1].round(4).tolist()))
    return out

FACE = [(f'caucasian/{t}', k, w) for t, k, w in [('eye-left-closure', 0, 1), ('eye-right-closure', 0, 1), ('eyebrows-left-down', 1, 1), ('eyebrows-right-down', 1, 1), ('nose-compression', 1, 1), ('mouth-retraction', 2, 1), ('mouth-part-later', 2, 1),
    ('eyebrows-left-inner-up', 3, 1), ('eyebrows-right-inner-up', 3, 1), ('nose-compression', 3, .8), ('mouth-upward-retraction', 3, .9), ('eyebrows-left-up', 4, 1), ('eyebrows-right-up', 4, 1), ('mouth-depression', 4, .4), ('mouth-pursing', 5, .7), ('mouth-protusion', 5, .6), ('nose-left-dilatation', 5, 1), ('nose-right-dilatation', 5, 1)]]
def expressions(sc):
    """Six shared face morphs as int8 offsets of 25 mm full scale: lids closed, brows down, lips drawn back over the guard, pain, brows raised, blowing out."""
    out = np.zeros((6, NB, 3))
    for t, k, w in FACE: i, d = mh.target('expression/units/' + t); m = i < NB; np.add.at(out[k], i[m], d[m] * sc * w)
    return np.clip(out / .025 * 127, -127, 127).round().astype(np.int8)

LIFT = 0.13  # metres, full scale of the packed shoulder correction
_RAISE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'raise.json')
def lifted(v, J, W):
    """What a raised arm does that bones cannot: the folds of the armpit are modelled for hanging arms and stay behind as a wing. Pose the man with his arms up (`raise.json`: world rotations taken from the game's own
    introduction), draw flank, armpit and chest in to where a ribcage and a stretched lat would be, and carry the difference back into the bind pose. One offset and one normal per vertex, blended in with the height of the arm."""
    w = np.array(json.load(open(_RAISE))).reshape(-1, 4); par = [-1 if p is None else ID[p] for _, p, _ in RIG]; p = J.copy(); qr = lambda q, x: x + 2 * np.cross(q[:, :3], np.cross(q[:, :3], x) + q[:, 3:] * x)
    for i, k in enumerate(par):
        if k >= 0: p[i] = p[k] + qr(w[k:k + 1], (J[i] - J[k])[None])[0]
    x, y, z, s = w.T; t = p - qr(w, J); d = np.stack([.5 * (t[:, 0] * s + t[:, 1] * z - t[:, 2] * y), .5 * (-t[:, 0] * z + t[:, 1] * s + t[:, 2] * x), .5 * (t[:, 0] * y - t[:, 1] * x + t[:, 2] * s), -.5 * (t * w[:, :3]).sum(1)], 1)
    i = np.argsort(-W[:NB], 1)[:, :4]; k = np.take_along_axis(W[:NB], i, 1); k /= k.sum(1, keepdims=True); sg = np.where((w[i] * w[i[:, :1]]).sum(-1) < 0, -1, 1) * k; r = (w[i] * sg[..., None]).sum(1); e = (d[i] * sg[..., None]).sum(1); l = np.linalg.norm(r, axis=1, keepdims=True); r /= l; e /= l
    b = v[:NB]; P = qr(r, b) + 2 * (r[:, 3:] * e[:, :3] - e[:, 3:] * r[:, :3] + np.cross(r[:, :3], e[:, :3])); up = ID['upper']; inv = w[up:up + 1] * [-1, -1, -1, 1]; loc = lambda a: qr(np.repeat(inv, len(a), 0), a - p[up]); X = loc(P); jo = loc(p); ss = lambda a, c, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (c - a), 0, 1)); T = X.copy(); size = np.ptp(b[:, 1]) / 1.8; reg = np.zeros(NB)
    arm = sum(W[:NB, ID[a + s_]] for a in ('farm', 'farmT', 'hand') for s_ in 'LR')
    for s_, sgn in (('L', 1), ('R', -1)):
        sh, el = jo[ID['uarm' + s_]], jo[ID['farm' + s_]]; u = (el - sh) / np.linalg.norm(el - sh); q = X - sh; a = q @ u; off = q - a[:, None] * u; out = X[:, 0] * sgn; y = X[:, 1]
        # half the width of the trunk from the lowest rib up to the shoulder, as a straight line: the outline of a man with his arms up
        y0 = jo[ID['spine3']][1] + .02 * size; ring = np.abs(y - y0) < .02 * size; w0 = np.quantile(np.abs(X[ring & (arm < .1), 0]), .96); w1 = abs(sh[0]) * .97; lim = w0 + (w1 - w0) * np.clip((y - y0) / (sh[1] - .035 * size - y0), 0, 1) ** 1.25; over = np.maximum(0, out - lim); body = ss(.055, -.01, a) * ss(y0 - .03, y0 + .05, y) * ss(sh[1] + .03 * size, sh[1] - .04 * size, y)
        T[:, 0] -= sgn * over * .82 * body
        # the underside of the upper arm thins toward the armpit instead of hanging from it
        R = np.linalg.norm(off, axis=1); low = ss(.0, .05 * size, -(off[:, 1])); near = ss(-.05, .02, a) * ss(.20 * size, .06 * size, a) * low * (out > 0); T -= off * (np.clip(1 - .062 * size / np.maximum(R, 1e-6), 0, .55) * near)[:, None]; reg = np.maximum(reg, np.maximum(body * (over > 0), near) + 0.)
    M, ni = neighbours(); g = reg.copy()
    for _ in range(4): g = np.maximum(g, .9 * (M @ g) * ni)
    g *= 1 - np.clip(arm * 3, 0, 1); D = T - X
    for _ in range(10): D = D * (1 - .5 * g[:, None]) + (M @ D) * ni[:, None] * .5 * g[:, None]
    lap = X + D
    for _ in range(6): lap = lap * (1 - .5 * g[:, None]) + (M @ lap) * ni[:, None] * .5 * g[:, None]
    D = lap - X; qd = mh.base()[2]['body'][:, :, 0]; back = lambda a: qr(r * [-1, -1, -1, 1], qr(np.repeat(w[up:up + 1], NB, 0), a)); return back(D), back(mh.vnormals(X + D, qd)) - back(mh.vnormals(X, qd))

def mass(v):
    """Kilograms from the enclosed volume at 1.03 kg per litre: keeps the shapes honest against the roster."""
    b = v[:NB]; q = mh.base()[2]['body'][:, :, 0]; t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); return float((b[t[:, 0]] * np.cross(b[t[:, 1]], b[t[:, 2]])).sum() / 6 * 1030)

def main():
    os.makedirs(OUT, exist_ok=True)
    _, vt, F = mh.base(); quads = F['body']
    # one render vertex per (position, uv) pair
    key, inv = np.unique(quads.reshape(-1, 2), axis=0, return_inverse=True); inv = inv.reshape(-1, 4)
    pos_of = key[:, 0]; uv = vt[key[:, 1]].copy(); uv[:, 1] = 1 - uv[:, 1]
    W0 = even(WEIGHTS, mh.base()[0], quads); W = ease(W0, mh.base()[0], quads); wi, ww = top4(W)
    R = roster(); index = np.concatenate([inv[:, [0, 1, 2]], inv[:, [0, 2, 3]]], 1).reshape(-1, 3)
    meta = dict(bones=[dict(name=n, parent=-1 if p is None else ID[p]) for n, p, _ in RIG], verts=len(key), tris=len(index), positions=NB,
                bodies={})
    with open(f'{OUT}/shared.bin', 'wb') as fh:
        fh.write(index.astype(np.uint16).tobytes()); fh.write(pos_of.astype(np.uint16).tobytes())
        fh.write((uv * 65535).round().astype(np.uint16).tobytes()); fh.write(wi[pos_of].tobytes()); fh.write(ww[pos_of].tobytes())
    np.savez(f'{TMP}/headkicked_shared.npz', quads=quads, inv=inv, pos_of=pos_of, uv=uv, W=W)
    for sid, S in SHAPES.items():
        f = R.get(sid); v = fit(sid, S, f); v = head_size(v, v[:NB, 1].max(), S.get('head', 1.)); v = traps(vault(v, S), S.get('traps', .010 + .010 * max(0, S['neck']))); v = define(v, S.get('define', .95) * (1.25 - (f['p']['fat'] if f else .5) * 1.6))
        if f: v = cauliflower(v, f['l']['cauliflowerEars'], sum(map(ord, sid)))
        print(f'            mass {mass(v):.0f} kg, roster {f["p"]["massKg"] if f else 0}')
        v0 = v.copy(); v = delts(v)  # anchors, collision volumes and damage spots are read before the last shaping, from the unspread weights: what touches what does not depend on how the skin is smoothed
        J = joints(v0); b = v[:NB]; lo, hi = b.min(0), b.max(0)
        with open(f'{OUT}/{sid}.bin', 'wb') as fh:
            fh.write(((b - lo) / (hi - lo) * 65535).round().astype(np.uint16).tobytes())
            fh.write(expressions((b[:, 1].max() - b[:, 1].min()) / 17.4).transpose(1, 0, 2).tobytes()); up_, un_ = lifted(v, J, W); fh.write(np.clip(up_ / LIFT * 127, -127, 127).round().astype(np.int8).tobytes()); fh.write(np.clip(un_ / 2 * 127, -127, 127).round().astype(np.int8).tobytes())
        eye = {s: dict(c=mh.joint(v, f'eye.{s}').round(5).tolist(), r=round(float(np.ptp(v[np.unique(F[f'helper-{s.lower()}-eye'][:, :, 0]), 0]) / 2), 5)) for s in 'LR'}
        meta['bodies'][sid] = dict(lo=lo.round(6).tolist(), hi=hi.round(6).tolist(), joints=J.round(5).tolist(), eye=eye, anchors=anchors(v0, J, W0), spots=spots(v0, J, eye, quads[:, :, 0], inv, uv), capsules=capsules(v0, J, W0),
                                   tip={s: mh.joint(v, f'finger3-3.{s}', 'tail').round(5).tolist() for s in 'LR'}, toeTip={s: mh.joint(v, f'toe1-2.{s}', 'tail').round(5).tolist() for s in 'LR'})
        np.save(f'{TMP}/headkicked_{sid}.npy', v)
    json.dump(meta, open(f'{OUT}/bodies.json', 'w'), separators=(',', ':'))
if __name__ == '__main__': main()
