"""Reader for the MakeHuman CC0 asset files (base mesh, .target morphs, skeleton, weights). Written from the
file formats, no application code involved. Units in: decimetres, Y up, +Z front, +X the body's left."""
import json, os, functools
import numpy as np
MH = os.environ.get('MH_DATA', '/home/claude/assets_src/mh/makehuman/data')

@functools.lru_cache(None)
def base():
    v, vt, faces, g = [], [], {}, None
    for l in open(f'{MH}/3dobjs/base.obj'):
        if l.startswith('v '): v.append([float(x) for x in l.split()[1:4]])
        elif l.startswith('vt '): vt.append([float(x) for x in l.split()[1:3]])
        elif l.startswith('g '): g = l.split()[1]
        elif l.startswith('f '): faces.setdefault(g, []).append([[int(x) - 1 for x in t.split('/')[:2]] for t in l.split()[1:]])
    return np.array(v), np.array(vt), {k: np.array(f) for k, f in faces.items()}

@functools.lru_cache(None)
def target(name):
    p = f'{MH}/targets/{name}.target'
    rows = [l.split() for l in open(p) if l.strip() and not l.startswith('#')]
    return np.array([int(r[0]) for r in rows], int), np.array([[float(x) for x in r[1:4]] for r in rows]).reshape(-1, 3)

def add(v, name, k):
    if abs(k) > 1e-6:
        i, d = target(name); np.add.at(v, i, d * k)

def pair(v, stem, k, lo='decr', hi='incr'):
    """Signed slider: negative uses the lo target, positive the hi target."""
    add(v, f'{stem}-{hi}' if k > 0 else f'{stem}-{lo}', abs(k))

def both(v, folder, stem, k, lo='decr', hi='incr'):
    for s in 'lr': pair(v, f'{folder}/{s}-{stem}', k, lo, hi)

def tri(x):
    """0..1 slider -> weights of (min, average, max)."""
    return {'min': max(0, 1 - 2 * x), 'average': 1 - abs(2 * x - 1), 'max': max(0, 2 * x - 1)}

def macro(ethnicity, age_old, muscle, weight, height, ideal):
    """ethnicity dict, age_old 0 young..1 old, muscle/weight 0..1, height/ideal -1..1"""
    v = base()[0].copy()
    tot = sum(ethnicity.values())
    ages = [('young', 1 - age_old), ('old', age_old)]
    for a, ka in ages:
        if ka <= 0: continue
        for e, k in ethnicity.items(): add(v, f'macrodetails/{e}-male-{a}', ka * k / tot)
        for m, km in tri(muscle).items():
            for w, kw in tri(weight).items():
                k = ka * km * kw
                if k <= 0: continue
                add(v, f'macrodetails/universal-male-{a}-{m}muscle-{w}weight', k)
                add(v, f'macrodetails/height/male-{a}-{m}muscle-{w}weight-{"max" if height > 0 else "min"}height', k * abs(height))
                add(v, f'macrodetails/proportions/male-{a}-{m}muscle-{w}weight-{"ideal" if ideal > 0 else "uncommon"}proportions', k * abs(ideal))
    return v

@functools.lru_cache(None)
def skeleton():
    return json.load(open(f'{MH}/rigs/default.mhskel')), json.load(open(f'{MH}/rigs/default_weights.mhw'))['weights']

def joint(v, bone, end='head'):
    s = skeleton()[0]
    return v[s['joints'][s['bones'][bone][end]]].mean(0)

def vnormals(v, quads):
    n = np.zeros_like(v)
    a, b, c, d = (v[quads[:, i]] for i in range(4))
    fn = np.cross(c - a, d - b)
    for i in range(4): np.add.at(n, quads[:, i], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
