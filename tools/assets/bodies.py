"""Stage 1: MakeHuman base mesh + morphs -> one shared topology and nine bodies in the runtime rig.
usage: python3 tools/assets/bodies.py   (writes public/assets/bodies)"""
import json, os, re, subprocess, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh
from shapes import SHAPES
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
OUT = f'{ROOT}/public/assets/bodies'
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
        v[idx] = p + free * amount * ((sm - p) * .75 + nrm * (.0012 + .0022 * lump[:, None]))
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
        put('wrist' + s, 'farm' + s, wr); kd = mid(P('f31' + s), P('f41' + s)); fd = kd - wr; pn = np.cross(P('f21' + s) - P('f51' + s), fd) * e; pn /= np.linalg.norm(pn)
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

def main():
    os.makedirs(OUT, exist_ok=True)
    _, vt, F = mh.base(); quads = F['body']
    # one render vertex per (position, uv) pair
    key, inv = np.unique(quads.reshape(-1, 2), axis=0, return_inverse=True); inv = inv.reshape(-1, 4)
    pos_of = key[:, 0]; uv = vt[key[:, 1]].copy(); uv[:, 1] = 1 - uv[:, 1]
    W = WEIGHTS; wi, ww = top4(W)
    R = roster(); index = np.concatenate([inv[:, [0, 1, 2]], inv[:, [0, 2, 3]]], 1).reshape(-1, 3)
    teeth = np.concatenate([F['helper-upper-teeth'], F['helper-lower-teeth']])[:, :, 0]; tk, tinv = np.unique(teeth, return_inverse=True); tinv = tinv.reshape(-1, 4)
    meta = dict(bones=[dict(name=n, parent=-1 if p is None else ID[p]) for n, p, _ in RIG], verts=len(key), tris=len(index), positions=NB,
                teeth=dict(verts=len(tk), upper=int(sum(t < 1e9 for t in tk) // 2), index=np.concatenate([tinv[:, [0, 1, 2]], tinv[:, [0, 2, 3]]], 1).reshape(-1).tolist()), bodies={})
    with open(f'{OUT}/shared.bin', 'wb') as fh:
        fh.write(index.astype(np.uint16).tobytes()); fh.write(pos_of.astype(np.uint16).tobytes())
        fh.write((uv * 65535).round().astype(np.uint16).tobytes()); fh.write(wi[pos_of].tobytes()); fh.write(ww[pos_of].tobytes())
    np.savez('/tmp/cagework_shared.npz', quads=quads, inv=inv, pos_of=pos_of, uv=uv, W=W)
    for sid, S in SHAPES.items():
        f = R.get(sid); v = fit(sid, S, f)
        if f: v = cauliflower(v, f['l']['cauliflowerEars'], sum(map(ord, sid)))
        J = joints(v); b = v[:NB]; lo, hi = b.min(0), b.max(0)
        with open(f'{OUT}/{sid}.bin', 'wb') as fh:
            fh.write(((b - lo) / (hi - lo) * 65535).round().astype(np.uint16).tobytes())
            fh.write(v[tk].astype(np.float32).tobytes())
        eye = {s: dict(c=mh.joint(v, f'eye.{s}').round(5).tolist(), r=round(float(np.ptp(v[np.unique(F[f'helper-{s.lower()}-eye'][:, :, 0]), 0]) / 2), 5)) for s in 'LR'}
        meta['bodies'][sid] = dict(lo=lo.round(6).tolist(), hi=hi.round(6).tolist(), joints=J.round(5).tolist(), eye=eye, anchors=anchors(v, J, W), capsules=capsules(v, J, W),
                                   tip={s: mh.joint(v, f'finger3-3.{s}', 'tail').round(5).tolist() for s in 'LR'}, toeTip={s: mh.joint(v, f'toe1-2.{s}', 'tail').round(5).tolist() for s in 'LR'})
        np.save(f'/tmp/cagework_{sid}.npy', v)
    json.dump(meta, open(f'{OUT}/bodies.json', 'w'), separators=(',', ':'))
main()
