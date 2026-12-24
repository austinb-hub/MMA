"""Stage 5: everybody who is not in the fight. Clothed, posed and simplified people for the hall: the crowd (drawn into an atlas of
cards when the arena loads), officials, commentators, photographers, camera crew, security, and the corner teams.
Bodies are MakeHuman CC0 shapes; poses, clothes and props are made here.
usage: python3 tools/assets/people.py   -> public/assets/arena/people.bin + people.json   (needs node for the simplifier)"""
import json, os, re, subprocess, sys, tempfile
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..')); OUT = f'{ROOT}/public/assets/arena'; NB = 13380
QUADS = mh.base()[2]['body'][:, :, 0]; TRIS = np.concatenate([QUADS[:, [0, 1, 2]], QUADS[:, [0, 2, 3]]])

# ------------------------------------------------------------------------------------------------ a plain rig: enough joints to sit, clap and point
JO = {'pelvis': 'spine05', 'spine': 'spine04', 'chest': 'spine02', 'neck': 'neck01', 'head': 'neck03'}
for s in 'LR': JO.update({f'clav{s}': f'clavicle.{s}', f'uarm{s}': f'upperarm01.{s}', f'farm{s}': f'lowerarm01.{s}', f'hand{s}': f'wrist.{s}', f'fa{s}': f'finger3-1.{s}', f'fb{s}': f'finger3-2.{s}', f'thumb{s}': f'finger1-2.{s}', f'thigh{s}': f'upperleg01.{s}', f'shin{s}': f'lowerleg01.{s}', f'foot{s}': f'foot.{s}'})
BN = list(JO); ID = {n: i for i, n in enumerate(BN)}
def bone_of(b):
    m = re.match(r'(.+)\.([LR])$', b); st, s = (m[1], m[2]) if m else (b, '')
    if b == 'root' or st.startswith('pelvis') or b == 'spine05': return 'pelvis'
    if b in ('spine04', 'spine03'): return 'spine'
    if st.startswith('spine') or st.startswith('breast'): return 'chest'
    if b in ('neck01', 'neck02'): return 'neck'
    if st in ('clavicle', 'shoulder01'): return 'clav' + s
    if st.startswith('upperarm'): return 'uarm' + s
    if st.startswith('lowerarm'): return 'farm' + s
    if st == 'wrist' or st.startswith('metacarpal'): return 'hand' + s
    if st.startswith('finger1'): return 'thumb' + s if st[-1] != '1' else 'hand' + s
    if st.startswith('finger'): return ('fa' if st[-1] == '1' else 'fb') + s
    if st.startswith('upperleg'): return 'thigh' + s
    if st.startswith('lowerleg'): return 'shin' + s
    if st in ('foot',) or st.startswith('toe'): return 'foot' + s
    return 'head'
def weights():
    W = np.zeros((19158, len(BN)))
    for b, rows in mh.skeleton()[1].items():
        r = np.array(rows)
        if len(r): np.add.at(W[:, ID[bone_of(b)]], r[:, 0].astype(int), r[:, 1])
    return W[:NB] / np.maximum(W[:NB].sum(1, keepdims=True), 1e-9)
W = weights()

def person(sex, H, eth, old, muscle, weight, face=()):
    v = mh.base()[0].copy(); tot = sum(eth.values())
    for a, ka in (('young', 1 - old), ('old', old)):
        if ka <= 0: continue
        for e, k in eth.items(): mh.add(v, f'macrodetails/{e}-{sex}-{a}', ka * k / tot)
        for m, km in mh.tri(muscle).items():
            for w, kw in mh.tri(weight).items(): mh.add(v, f'macrodetails/universal-{sex}-{a}-{m}muscle-{w}weight', ka * km * kw)
    for f, k in face: mh.add(v, f, k)
    b = v[:NB]; s = H / np.ptp(b[:, 1]); v = v * s; v[:, 1] -= v[:NB, 1].min(); J = {n: mh.joint(v, j) for n, j in JO.items()}; J['pelvis'] = (J['thighL'] + J['thighR']) / 2 + [0, .06, 0]; v[:, 2] -= J['pelvis'][2]; J = {n: p - [0, 0, 0] for n, p in J.items()}
    z = mh.joint(v, 'upperleg01.L')[2]; J = {n: mh.joint(v, j) for n, j in JO.items()}; J['pelvis'] = (J['thighL'] + J['thighR']) / 2 + [0, .06, 0]
    return dict(v=v[:NB], full=v, J=J, H=H, eye=mh.joint(v, 'eye.L'), sex=sex)

def rx(a): c, s = np.cos(a), np.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def ry(a): c, s = np.cos(a), np.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def rz(a): c, s = np.cos(a), np.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
def rax(ax, a): ax = np.array(ax, float) / np.linalg.norm(ax); K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]]); return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K
def nz(x): return x / max(np.linalg.norm(x), 1e-9)
def frame(d, pole): d = nz(d); n = nz(np.cross(d, pole)); return np.stack([d, n, np.cross(d, n)], 1)

def pose(p, P):
    """P: pelvis (height as a share of standing, x, z), lean (pelvis pitch), bend (spine), twist, head (yaw, pitch), hands L/R (x, y, z in metres
    from the middle of the shoulders, or absolute with 'abs'), poles, twists, curl; feet L/R absolute, knees."""
    J, R, T = p['J'], {}, {}; k = p['H'] / 1.8; stand = J['pelvis'][1]
    y, x, z = P.get('pelvis', (1, 0, 0)); T['pelvis'] = np.array([x, y * stand if y <= 1.05 else y, z]); R['pelvis'] = ry(P.get('turn', 0)) @ rx(P.get('lean', 0))
    def child(n, q, rot): R[n] = rot; T[n] = T[q] + R[q] @ (J[n] - J[q])
    b, tw, sd = P.get('bend', 0), P.get('twist', 0), P.get('side', 0)
    child('spine', 'pelvis', R['pelvis'] @ ry(tw * .4) @ rx(b * .45) @ rz(sd * .5)); child('chest', 'spine', R['spine'] @ ry(tw * .6) @ rx(b * .55) @ rz(sd * .5))
    hy, hp = P.get('head', (0, 0)); H = ry(hy) @ rx(hp); q = np.array(R['chest']); child('neck', 'chest', .5 * (q + H) if np.linalg.det(.5 * (q + H)) > .3 else H); u, _, vt = np.linalg.svd(R['neck']); R['neck'] = u @ vt; child('head', 'neck', H)
    mid = T['chest'] + R['chest'] @ ((J['uarmL'] + J['uarmR']) / 2 - J['chest'])
    for s, e in (('L', 1), ('R', -1)):
        tgt = np.array(P.get('hand' + s, (e * .22, -.62, .06)), float); tgt = tgt if P.get('abs' + s) else mid + (R['chest'] @ (tgt * k) if not P.get('world' + s) else tgt * k)
        up = np.clip((tgt[1] - mid[1]) / (.55 * k), 0, 1); child('clav' + s, 'chest', R['chest'] @ rz(e * .35 * up)); sh = T['clav' + s] + R['clav' + s] @ (J['uarm' + s] - J['clav' + s]); T['uarm' + s] = sh
        a, b_ = J['farm' + s] - J['uarm' + s], J['hand' + s] - J['farm' + s]; la, lb = np.linalg.norm(a), np.linalg.norm(b_); d = tgt - sh; D = min(np.linalg.norm(d), (la + lb) * .995); d = nz(d); pole = np.array(P.get('elbow' + s, (e * .5, -.6, -.6)), float); pole = nz(pole - d * (pole @ d)); c = (la * la + D * D - lb * lb) / (2 * la * D); c = np.clip(c, -1, 1)
        el = sh + d * la * c + pole * la * np.sqrt(1 - c * c); wr = sh + d * D; R['uarm' + s] = frame(el - sh, pole) @ frame(a, [0, 0, -1]).T; T['farm' + s] = el; t = P.get('roll' + s, 0); f = frame(wr - el, pole); R['farm' + s] = rax(wr - el, t * .5) @ f @ frame(b_, [0, 0, -1]).T; T['hand' + s] = wr
        R['hand' + s] = rax(wr - el, t) @ f @ frame(b_, [0, 0, -1]).T @ rax([0, 0, 1], e * P.get('wrist' + s, 0)); cu = P.get('curl' + s, P.get('curl', .5)); ax = np.cross(J['fa' + s] - J['hand' + s], [0, 0, 1.]); ax = nz(np.cross(nz(J['fb' + s] - J['fa' + s]), nz(np.cross(J['fa' + s] - J['hand' + s], J['thumb' + s] - J['hand' + s])))) * e
        child('fa' + s, 'hand' + s, R['hand' + s] @ rax(ax, cu * 1.3)); child('fb' + s, 'fa' + s, R['fa' + s] @ rax(ax, cu * 1.5)); child('thumb' + s, 'hand' + s, R['hand' + s])
        hp_ = T['pelvis'] + R['pelvis'] @ (J['thigh' + s] - J['pelvis']); T['thigh' + s] = hp_; a, b_ = J['shin' + s] - J['thigh' + s], J['foot' + s] - J['shin' + s]; la, lb = np.linalg.norm(a), np.linalg.norm(b_); ank = np.array(P.get('foot' + s, (e * .11, 0, .0)), float); toe = P.get('toe' + s, (e * .18, 0)); ank = ank + [0, J['foot' + s][1], 0]
        d = ank - hp_; D = min(np.linalg.norm(d), (la + lb) * .998); d = nz(d); pole = np.array(P.get('knee' + s, (e * .15, .1, 1)), float); pole = nz(pole - d * (pole @ d)); c = np.clip((la * la + D * D - lb * lb) / (2 * la * D), -1, 1); kn = hp_ + d * la * c + pole * la * np.sqrt(1 - c * c); an = hp_ + d * D
        R['thigh' + s] = frame(kn - hp_, pole) @ frame(a, [0, 0, 1]).T; T['shin' + s] = kn; R['shin' + s] = frame(an - kn, pole) @ frame(b_, [0, 0, 1]).T; T['foot' + s] = an; R['foot' + s] = ry(toe[0]) @ rx(toe[1])
    v = np.zeros((NB, 3))
    for n in BN: w = W[:, ID[n]]; m = w > 0; v[m] += w[m, None] * ((p['v'][m] - J[n]) @ R[n].T + T[n])
    return v, R, T

E_ = np.concatenate([QUADS[:, [i, (i + 1) % 4]] for i in range(4)]); E_ = np.concatenate([E_, E_[:, ::-1]])
def smooth(a, m, it, k=.6):
    """Laplacian over the vertices in m only."""
    e = E_[m[E_].all(1)]; n = np.bincount(e[:, 0], minlength=NB)
    for _ in range(it): s = np.zeros_like(a); np.add.at(s, e[:, 0], a[e[:, 1]]); s = s / np.maximum(n, 1)[:, None]; a = np.where((m & (n > 0))[:, None], a * (1 - k) + s * k, a)
    return a
def normals(v, t):
    n = np.zeros_like(v); f = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    for i in range(3): np.add.at(n, t[:, i], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
col = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
SKIN, HAIR, TOP, BOTTOM, OTHER = 1, 2, 3, 4, 0   # what the renderer may recolour

class Mesh:
    def __init__(s): s.v, s.c, s.m, s.t, s.n = [], [], [], [], 0
    def add(s, v, t, c, m=OTHER): v = np.asarray(v, float); c = np.broadcast_to(c, (len(v), 3)); s.v.append(v); s.c.append(c.copy()); s.m.append(np.broadcast_to(m, len(v)).copy()); s.t.append(np.asarray(t).reshape(-1, 3) + s.n); s.n += len(v)
    def box(s, c, size, colour, rot=np.eye(3), m=OTHER):
        q = np.array([[x, y, z] for x in (-.5, .5) for y in (-.5, .5) for z in (-.5, .5)]) * size; F = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        s.add(np.concatenate([q[list(f)] @ rot.T + c for f in F]), [[i * 4 + a for a in tr] for i in range(6) for tr in ((0, 1, 2), (0, 2, 3))], col(colour), m)
    def tube(s, a, b, r0, r1, colour, n=10, m=OTHER, caps=True):
        a, b = np.array(a, float), np.array(b, float); d = nz(b - a); u = nz(np.cross(d, [0, 0, 1] if abs(d[2]) < .9 else [1, 0, 0])); w = np.cross(d, u); an = np.arange(n) / n * 2 * np.pi; ring = np.cos(an)[:, None] * u + np.sin(an)[:, None] * w; v = np.concatenate([a + ring * r0, b + ring * r1]); t = []
        for i in range(n): j = (i + 1) % n; t += [[i, j, n + i], [j, n + j, n + i]]
        s.add(v, t, col(colour), m)
        if caps:
            for c, rr, r, f in ((a, ring, r0, 1), (b, ring, r1, 0)): s.add(np.concatenate([[c], c + rr * r]), [[0, 1 + (i + 1) % n, 1 + i] if f else [0, 1 + i, 1 + (i + 1) % n] for i in range(n)], col(colour), m)
    def ball(s, c, r, colour, m=OTHER, n=8):
        v, t = [], []
        for i in range(n // 2 + 1):
            for j in range(n): a, b = i / (n // 2) * np.pi, j / n * 2 * np.pi; v.append([np.sin(a) * np.cos(b), np.cos(a), np.sin(a) * np.sin(b)])
        for i in range(n // 2):
            for j in range(n): a, b, c_, d = i * n + j, i * n + (j + 1) % n, (i + 1) * n + j, (i + 1) * n + (j + 1) % n; t += [[a, b, c_], [b, d, c_]]
        s.add(np.array(v) * r + c, t, col(colour), m)
    def done(s): return np.concatenate(s.v), np.concatenate(s.c), np.concatenate(s.m), np.concatenate(s.t)

def dress(p, P, L, props=None):
    """L: skin, hair (colour or None), long (bool), cap, top (colour), sleeve ('long'|'short'|'none'), jacket, shirt, tie, bottom, bare legs, shoes, beard."""
    v, R, T = pose(p, P); b = p['v']; J = p['J']; k = p['H'] / 1.8; dom = W.argmax(1); g = lambda *n: W[:, [ID[x + s] if x + s in ID else ID[x] for x in n for s in (['L', 'R'] if x + 'L' in ID else [''])]].sum(1)
    n = normals(v, TRIS); trunk = g('pelvis', 'spine', 'chest', 'clav'); neck = J['neck'][1]; crotch = b[(np.abs(b[:, 0]) < .012 * k) & (g('pelvis', 'thigh') > .6)][:, 1].min()
    cut = {'long': g('uarm', 'farm'), 'short': g('uarm') * ((np.abs(b[:, 0]) < np.abs(J['farmL'][0]) - .02 * k)), 'none': 0 * trunk}[L.get('sleeve', 'long')]
    hem = J['pelvis'][1] - (.12 if L.get('jacket') else .02) * k; collar = b[:, 1] < neck + (.035 * k) + .25 * np.maximum(0, -b[:, 2] + J['neck'][2])
    top = (trunk + cut + .3 * g('neck') > .5) & collar & (b[:, 1] > hem); bottom = (g('pelvis', 'thigh', 'shin') > .5) & ~top & (b[:, 1] > (.42 * k if L.get('bare') else .055 * k)); shoes = (g('foot') > .4) & ~bottom | (b[:, 1] < .06 * k)
    c = np.tile(col(L['skin']), (NB, 1)); m = np.full(NB, SKIN)
    # a face made of tones: sockets, brows and lips carry it at this size
    face = g('head') > .5; ex, ey, ez = p['eye']; d = np.minimum(np.hypot(b[:, 0] - ex, (b[:, 1] - ey) * 1.5), np.hypot(b[:, 0] + ex, (b[:, 1] - ey) * 1.5)); front = b[:, 2] > ez - .012 * k
    c[face & front & (d < .017 * k)] *= .28; brow = face & front & (np.abs(b[:, 1] - ey - .022 * k) < .007 * k) & (np.abs(np.abs(b[:, 0]) - ex) < .022 * k); c[brow] *= .5; mo = b[:, 1] - (ey - .072 * k); lips = face & (b[:, 2] > ez + .005) & (np.abs(mo) < .008 * k) & (np.abs(b[:, 0]) < .024 * k); c[lips] *= [.72, .5, .5]
    if L.get('beard'): q = face & (b[:, 2] > ez - .07 * k) & (b[:, 1] < ey - .055 * k) & ~lips; c[q] = c[q] * .35 + col(L['hair'] or '333333') * .65
    M = Mesh(); w0 = v.copy()
    # cloth: bridges hollows, hangs clear, ends in an edge that stands off the skin
    def cloth(mask, off, it, colour, mat):
        nonlocal v, c, m
        s = smooth(v, mask, it); nn = normals(s, TRIS); depth = np.maximum(0, ((v - s) * nn).sum(1)); s = s + nn * (np.minimum(depth, .035 * k) + off)[:, None]; v = np.where(mask[:, None], smooth(s, mask, 2), v); c[mask] = colour; m[mask] = mat
    cloth(bottom, .010 * k, 6, col(L['bottom']), BOTTOM if not L.get('bare') else BOTTOM); cloth(top, (.018 if L.get('jacket') else .011) * k, 10 if L.get('jacket') else 7, col(L['top']), TOP); cloth(shoes, .012 * k, 3, col(L.get('shoes', '15151a')), OTHER)
    if L.get('jacket'):
        chest = top & (b[:, 2] > J['chest'][2] + .03 * k) & (b[:, 1] > J['spine'][1] - .02 * k) & (g('chest', 'spine', 'clav', 'neck') > .5); wide = .012 * k + np.clip(b[:, 1] - J['spine'][1], 0, 1) * .24; q = chest & (np.abs(b[:, 0]) < wide); c[q] = col(L.get('shirt', 'dedede')); m[q] = OTHER; t_ = q & (np.abs(b[:, 0]) < .017 * k)
        if L.get('tie'): c[t_] = col(L['tie'])
    if L.get('bib'): q = top & (g('chest', 'spine', 'clav') > .5); c[q] = col(L['bib'])
    # hair
    hy = b[:, 1] - ey; az = (b[:, 2] - J['head'][2]) / (.1 * k); scalp = face & (hy > np.where(az > .45, .062, np.where(az > -.3, .018, -.052)) * k) & (np.abs(b[:, 0]) < .085 * k)
    if L.get('hair') and not L.get('cap'): v = np.where(scalp[:, None], smooth(v + n * (L.get('puff', .018) * k), scalp, 3), v); c[scalp] = col(L['hair']); m[scalp] = HAIR
    if L.get('cap'):
        capm = face & (hy > .045 * k) & (np.abs(b[:, 0]) < .1); v = np.where(capm[:, None], smooth(v + n * (.012 * k), capm, 6), v); c[capm] = col(L['cap']); m[capm] = TOP if L.get('capteam') else OTHER; Rh = R['head']; o = T['head'] + Rh @ (np.array([0, ey + .052 * k, ez + .045 * k]) - J['head']); s_ = -1 if L.get('capback') else 1
        if s_ > 0: M.box(o, (.15 * k, .010, .09 * k), L['cap'], Rh @ rx(.18), TOP if L.get('capteam') else OTHER)
    # every face belongs to one thing, and cloth ends on a line: faces that cross a hem, a cuff, a collar or a lapel are cut there
    sleeve = {'short': np.abs(J['farmL'][0]) - .02 * k, 'long': np.abs(J['handL'][0]), 'none': np.abs(J['uarmL'][0]) + .03 * k}[L.get('sleeve', 'long')]; collar_f = b[:, 1] - (neck + .035 * k + .25 * np.maximum(0, -b[:, 2] + J['neck'][2])); wide_f = np.abs(b[:, 0]) - (.012 * k + np.clip(b[:, 1] - J['spine'][1], 0, 1) * .24); torso = g('uarm', 'farm', 'hand') < .5; pv, pc, pm = [], [], []; soft = {q: smooth((m == q).astype(float)[:, None], np.ones(NB, bool), 5)[:, 0] for q in set(m.tolist())}  # any other edge: where the two kinds, blurred, weigh the same
    for t in TRIS:
        M3 = m[t]; C3 = c[t]
        if (M3 == M3[0]).all() and (np.abs(C3 - C3[0]).max() < .02 or M3[0] == SKIN): pv.append(v[t]); pc.append(C3); pm.append(M3); continue
        S = set(M3.tolist()); q = t
        f = b[q, 1] - hem if S == {TOP, BOTTOM} or S == {SKIN, BOTTOM} and b[q, 1].mean() > crotch else np.abs(b[q, 0]) - sleeve if S == {TOP, SKIN} and not torso[q].any() else wide_f[q] if S == {TOP, OTHER} and L.get('jacket') else None
        pos = None if f is None else f > 0
        if len(S) == 2 and (pos is None or pos.all() or not pos.any()): x_, y_ = sorted(S); f = soft[x_][q] - soft[y_][q]; pos = f > 0
        if pos is None or pos.all() or not pos.any(): w = 1 if (M3[1] == M3[2] and np.abs(C3[1] - C3[2]).max() < .02) else 0; pv.append(v[q]); pc.append(np.repeat(C3[w][None], 3, 0)); pm.append(np.repeat(M3[w], 3)); continue
        a = int(np.nonzero(pos)[0][0] if pos.sum() == 1 else np.nonzero(~pos)[0][0]); o3 = [a, (a + 1) % 3, (a + 2) % 3]; A, B, D = v[q[o3]]; fa, fb, fd = f[o3]; ab, ad = A + (B - A) * fa / (fa - fb), A + (D - A) * fa / (fa - fd)
        ka, kb = o3[0], next((x for x in o3[1:] if M3[x] != M3[o3[0]]), o3[1])  # colours come from whoever is on that side
        for tri, w in (((A, ab, ad), ka), ((ab, B, D), kb), ((ab, D, ad), kb)): pv.append(np.array(tri)); pc.append(np.repeat(C3[w][None], 3, 0)); pm.append(np.repeat(M3[w], 3))
    pv = np.concatenate(pv); M.add(pv, np.arange(len(pv)).reshape(-1, 3), np.concatenate(pc), np.concatenate(pm))
    if L.get('long'):
        # MakeHuman's own hair helper: a shell of long hair
        q = mh.base()[2]['helper-hair'][:, :, 0]; ids, inv = np.unique(q, return_inverse=True); q = inv.reshape(-1, 4); h0 = p['full'][ids]; fc = h0[q].mean(1); q = q[~((fc[:, 2] > ez - .045 * k) & (fc[:, 1] < ey + .035 * k)) & (fc[:, 1] > ey - (.26 if L.get('long') == 1 else .12) * k)]; h = h0 - J['head']; low = h[:, 1] < -.17 * k; h = h @ R['head'].T + T['head']; M.add(h, np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), col(L['hair']), HAIR)
    if props: props(M, dict(v=v, R=R, T=T, k=k, p=p, J=J, at=lambda bn, o: T[bn] + R[bn] @ (np.array(o) * k), head=lambda o: T['head'] + R['head'] @ (np.array([o[0] * k, ey + o[1] * k, ez + o[2] * k]) - J['head'])))
    return M.done()

# ------------------------------------------------------------------------------------------------ props
def chair(M, q, c='1c1c20', back=True): M.box([0, .43, -.03], [.44, .05, .42], c); back and M.box([0, .72, -.26], [.44, .36, .04], c); [M.box([x, .21, z], [.03, .42, .03], '3a3a40') for x in (-.2, .2) for z in (-.22, .15)]
def headset(M, q):
    for e in (1, -1): M.ball(q['head']([e * .078, -.005, -.075]), .034, '17171a', n=6)
    M.tube(q['head']([.082, .0, -.075]), q['head']([.0, .125, -.07]), .008, .008, '17171a', 5, caps=False); M.tube(q['head']([-.082, .0, -.075]), q['head']([.0, .125, -.07]), .008, .008, '17171a', 5, caps=False); M.tube(q['head']([.078, -.02, -.06]), q['head']([.028, -.075, .045]), .005, .008, '17171a', 5)
def dslr(M, q, hood=.16): o = q['head']([0, -.005, .075]); R = q['R']['head']; M.box(o, [.14, .10, .07], '121214', R); M.tube(o + R @ [0, -.005, .03], o + R @ [0, -.005, .05 + hood], .042, .052, '18181b', 10); M.tube(o + R @ [0, -.005, .05 + hood], o + R @ [0, -.005, .052 + hood], .047, .047, '5a6470', 10)
def betacam(M, q):
    o = q['head']([-.17, -.02, -.03]); R = ry(0); M.box(o, [.12, .19, .42], '1a1b1f', R); M.box(o + [0, 0, -.27], [.10, .16, .12], '26272c', R); M.tube(o + [0, -.01, .2], o + [0, -.01, .46], .055, .065, '141416', 12); M.box(o + [0, -.01, .49], [.15, .12, .06], '0e0e10', R); M.box(o + [.0, .13, .05], [.03, .03, .26], '1a1b1f', R); M.box(o + [.10, .02, .14], [.09, .06, .09], '101012', R); M.box(o + [0, .15, .16], [.06, .025, .03], 'ff2a20', R)
def bottle(M, a, b, c='c9d6de', cap='1d4fb0'): a, b = np.array(a, float), np.array(b, float); M.tube(a, a + (b - a) * .72, .036, .036, c, 9); M.tube(a + (b - a) * .72, a + (b - a) * .84, .036, .016, c, 9); M.tube(a + (b - a) * .84, b, .014, .010, cap, 7)

SIT = dict(pelvis=(.52, 0, -.06), footL=(.13, 0, .38), footR=(-.14, 0, .36), lean=-.10, bend=.12)
def sit(**k): return {**SIT, **k}
CROWD_POSES = {
 # quiet, seated
 'lap': sit(handL=(.12, -.42, .30), handR=(-.12, -.42, .30), curl=.4), 'lean': sit(lean=.35, bend=.35, head=(0, -.1), handL=(.07, -.30, .36), handR=(-.05, -.33, .36), curl=.7), 'cross': sit(lean=-.16, handL=(-.10, -.20, .22), handR=(.10, -.24, .22), elbowL=(.7, -.6, .2), elbowR=(-.7, -.6, .2), head=(.1, 0)),
 'chin': sit(lean=.2, bend=.3, handR=(-.02, -.04, .24), elbowR=(-.4, -1, .2), handL=(.05, -.38, .3), curlR=.9), 'phone': sit(handL=(.08, .02, .34), handR=(-.06, .02, .34), elbowL=(.7, -.8, 0), elbowR=(-.7, -.8, 0), curl=.7), 'drink': sit(handR=(-.16, -.22, .30), handL=(.14, -.42, .3), curlR=.8),
 # taken by it, still seated
 'clap': sit(handL=(.05, -.12, .33), handR=(-.05, -.12, .33), elbowL=(.9, -.5, -.1), elbowR=(-.9, -.5, -.1), curl=.05, lean=.02), 'mouth': sit(handL=(.05, .10, .16), handR=(-.05, .10, .16), elbowL=(.8, -.6, .1), elbowR=(-.8, -.6, .1), curl=.4, lean=.05), 'head': sit(handL=(.11, .32, .02), handR=(-.11, .32, .02), elbowL=(1, .3, .3), elbowR=(-1, .3, .3), curl=.3, lean=-.05), 'point': sit(handR=(-.08, .06, .58), handL=(.14, -.4, .3), curlR=.5, lean=.12),
 # on their feet
 'up': dict(handL=(.30, .52, .10), handR=(-.30, .55, .06), curl=.1, head=(0, -.12), footL=(.15, 0, .02), footR=(-.16, 0, -.05)), 'fists': dict(handL=(.22, .42, .16), handR=(-.36, .60, .04), curl=1, head=(.1, -.1), footL=(.16, 0, .04), footR=(-.15, 0, -.04)), 'one': dict(handR=(-.20, .60, .16), handL=(.24, -.36, .22), curlR=1, curlL=.6, head=(-.1, -.05), twist=.2, footL=(.13, 0, .06), footR=(-.15, 0, -.05)),
 'standclap': dict(handL=(.05, .02, .33), handR=(-.05, .02, .33), elbowL=(.9, -.5, -.1), elbowR=(-.9, -.5, -.1), curl=.05, footL=(.12, 0, 0), footR=(-.13, 0, .02)), 'film': dict(handL=(.07, .16, .34), handR=(-.06, .16, .34), elbowL=(.7, -.8, 0), elbowR=(-.7, -.8, 0), curl=.7, footL=(.12, 0, 0), footR=(-.13, 0, .02)), 'shout': dict(handL=(.10, .14, .20), handR=(-.10, .14, .20), elbowL=(1, -.4, 0), elbowR=(-1, -.4, 0), curl=.2, head=(0, -.1), lean=.08, footL=(.13, 0, .08), footR=(-.13, 0, -.06)),
}
def phone(M, q): o = (q['T']['handL'] + q['T']['handR']) / 2 + [0, .10 * q['k'], .03]; M.box(o, [.15, .075, .009], '101014')
def cup(M, q): o = q['at']('handR', [0, 0, 0]) + [0, .02, .06]; M.tube(o, o + [0, .12, 0], .033, .042, 'e8e4da', 8)
A, C, S = 'african', 'caucasian', 'asian'
# who, clothes, and the four pictures of each: quiet, a second quiet one, taken, on the feet
CROWD = [
 (dict(sex='male', H=1.80, eth={C: 1}, old=.15, muscle=.55, weight=.5), dict(skin='c79a7e', hair='3a2a1c', top='30384a', sleeve='short', bottom='1c2230', beard=1), ('lap', 'lean', 'clap', 'up')),
 (dict(sex='male', H=1.76, eth={A: 1}, old=.1, muscle=.6, weight=.5), dict(skin='5d3d2b', hair='15110f', puff=.010, top='7a1f24', sleeve='short', bottom='20242c'), ('cross', 'lap', 'mouth', 'fists')),
 (dict(sex='female', H=1.66, eth={C: 1}, old=.05, muscle=.4, weight=.4), dict(skin='d0a48b', hair='6a4526', long=1, puff=.012, top='20222a', sleeve='short', bottom='2a3148'), ('lap', 'phone', 'clap', 'film')),
 (dict(sex='male', H=1.84, eth={C: 1}, old=.55, muscle=.45, weight=.75), dict(skin='c08f78', hair='8d8a86', top='4a5058', sleeve='long', jacket=1, shirt='c9ccd2', bottom='22242a'), ('cross', 'chin', 'clap', 'standclap')),
 (dict(sex='male', H=1.72, eth={S: 1}, old=.08, muscle=.45, weight=.4), dict(skin='c4987a', hair='14120f', puff=.022, top='d8d6d0', sleeve='short', bottom='242830'), ('lean', 'drink', 'head', 'one')),
 (dict(sex='female', H=1.70, eth={A: 1}, old=.05, muscle=.4, weight=.45), dict(skin='6b4631', hair='17120f', puff=.045, top='b88a2c', sleeve='none', bottom='1b1b20'), ('lap', 'cross', 'mouth', 'up')),
 (dict(sex='male', H=1.86, eth={C: .6, A: .4}, old=.1, muscle=.7, weight=.65), dict(skin='a0745a', hair='2a1d14', cap='2a4a86', top='1f2328', sleeve='long', bottom='282d38', beard=1), ('drink', 'cross', 'point', 'fists')),
 (dict(sex='male', H=1.77, eth={C: 1}, old=.3, muscle=.4, weight=.9), dict(skin='cc9f88', hair='5a4028', puff=.008, top='5c6b58', sleeve='short', bottom='30343c', beard=1), ('lap', 'chin', 'clap', 'shout')),
 (dict(sex='female', H=1.64, eth={S: 1}, old=.1, muscle=.35, weight=.35), dict(skin='d2a78a', hair='120f0e', long=1, puff=.010, top='8b3040', sleeve='long', bottom='1a1b22'), ('phone', 'lap', 'head', 'standclap')),
 (dict(sex='male', H=1.79, eth={C: .5, S: .5}, old=.0, muscle=.5, weight=.35), dict(skin='b98a6c', hair='1d1713', puff=.02, top='4b4f7a', sleeve='long', bottom='22252d'), ('phone', 'lean', 'point', 'film')),
 (dict(sex='female', H=1.72, eth={C: 1}, old=.35, muscle=.4, weight=.55), dict(skin='d3a990', hair='b08a56', long=1, puff=.012, top='e0ddd6', sleeve='long', jacket=1, shirt='22242c', bottom='15161a'), ('cross', 'lap', 'clap', 'standclap')),
 (dict(sex='male', H=1.82, eth={A: .8, C: .2}, old=.3, muscle=.65, weight=.6), dict(skin='4e3324', hair=None, top='2c2c30', sleeve='long', jacket=1, shirt='8a2f2a', bottom='1c1c20'), ('chin', 'cross', 'point', 'one')),
]
SUIT = dict(sleeve='long', jacket=1, bottom='15171d'); CREW = dict(sleeve='short', top='16171b', bottom='1b1c21')
def table_things(M, q): chair(M, q)
def judge(M, q): chair(M, q); M.box([-.02, .79, .47], [.22, .012, .30], 'e8e6df', rx(-.08)); M.tube(q['T']['handR'] + [0, .0, .05], q['T']['handR'] + [.02, .10, .0], .005, .005, '1a2a6a', 5)
def timer(M, q): chair(M, q); headset(M, q)
def caller(M, q): chair(M, q); headset(M, q)
def shooter(M, q): dslr(M, q)
def longlens(M, q): dslr(M, q, .30)
def operator(M, q): betacam(M, q); headset(M, q)
def guard(M, q): M.tube(q['head']([.076, -.01, -.07]), q['at']('neck', [.05, .02, -.06]), .004, .004, 'd8d8d0', 4)
def coach(M, q): bottle(M, q['T']['handR'] + [0, -.10, .05], q['T']['handR'] + [.0, .13, .06])
def cutman(M, q):
    d = q['T']['handR'] + q['R']['handR'] @ (q['J']['fbR'] - q['J']['handR']); M.tube(d, d + [.05, .03, .09], .004, .004, 'e8e4da', 5); M.ball(d + [.055, .033, .098], .010, 'e9e6dc', n=6); M.box(q['at']('pelvis', [0, .02, .13]), [.24, .10, .06], '1d1e22', q['R']['pelvis'])
def second(M, q): b = q['T']['handL'] + [0, -.03, .05]; M.box(b, [.12, .10, .06], 'b9cbd6', ry(.2))
def P_(**k): return k
STAFF = {  # name: (tris, person, looks, pose, props)
 'judge': (950, dict(sex='male', H=1.78, eth={C: 1}, old=.6, muscle=.4, weight=.55), dict(SUIT, skin='c99c83', hair='77736c', top='23262e', shirt='d9dce2', tie='5a1c22'), sit(lean=.16, bend=.15, handL=(.17, .80, .36), handR=(-.12, .80, .40), absL=1, absR=1, head=(0, -.22), curlR=.8), judge),
 'judge2': (950, dict(sex='female', H=1.68, eth={A: .6, C: .4}, old=.4, muscle=.4, weight=.5), dict(SUIT, skin='7d543c', hair='1a1411', puff=.03, top='2a2230', shirt='cfcfd6'), sit(lean=.06, bend=.1, handL=(.12, .80, .36), handR=(-.14, .80, .38), absL=1, absR=1, head=(.1, -.2), curlR=.8), judge),
 'timer': (1050, dict(sex='male', H=1.74, eth={S: .7, C: .3}, old=.35, muscle=.4, weight=.5), dict(SUIT, skin='c1957a', hair='1c1a18', top='1b1d22', shirt='1b1d22'), sit(lean=.1, bend=.12, handL=(.20, .80, .38), handR=(-.08, .82, .44), absL=1, absR=1, head=(.05, -.18)), timer),
 'caller1': (1100, dict(sex='male', H=1.83, eth={C: 1}, old=.4, muscle=.5, weight=.55), dict(SUIT, skin='c8987e', hair='4a3524', puff=.024, top='26304a', shirt='e2e4e8', tie='7a1c22'), sit(handR=(-.24, -.10, .40), handL=(.16, .80, .38), absL=1, curlR=.15, rollR=1.2, head=(-.25, -.18), twist=-.15), caller),
 'caller2': (1100, dict(sex='male', H=1.77, eth={A: 1}, old=.35, muscle=.75, weight=.6), dict(SUIT, skin='573827', hair=None, top='3a2c2c', shirt='1b1b1f'), sit(lean=.12, bend=.12, handL=(.12, .80, .38), handR=(-.16, .80, .38), absL=1, absR=1, head=(.15, -.2)), caller),
 'photo1': (950, dict(sex='male', H=1.79, eth={C: 1}, old=.2, muscle=.45, weight=.5), dict(CREW, skin='c69a80', hair='38281b', bib='3e4650', beard=1), P_(lean=.22, bend=.18, pelvis=(.97, 0, -.05), handL=(.03, .13, .38), handR=(-.09, .17, .24), elbowL=(.5, -1, .1), elbowR=(-.7, -.9, 0), curl=.7, head=(0, .04), footL=(.16, 0, .16), footR=(-.16, 0, -.14)), shooter),
 'photo2': (950, dict(sex='female', H=1.69, eth={S: 1}, old=.1, muscle=.4, weight=.4), dict(CREW, skin='cda184', hair='14110f', long=1, puff=.012, bib='3e4650'), P_(lean=.15, bend=.12, handL=(.02, .15, .42), handR=(-.09, .17, .24), elbowL=(.4, -1, .1), elbowR=(-.7, -.9, 0), curl=.7, head=(0, -.03), footL=(.14, 0, .12), footR=(-.14, 0, -.12)), longlens),
 'camera': (1200, dict(sex='male', H=1.82, eth={C: .8, A: .2}, old=.25, muscle=.6, weight=.55), dict(CREW, skin='b88a70', hair='2d2119', cap='1a1b1f', capback=1), P_(handR=(-.20, .10, .34), handL=(.02, .12, .40), elbowR=(-.6, -1, .1), elbowL=(.5, -1, .1), curl=.7, head=(-.05, .02), footL=(.20, 0, .18), footR=(-.18, 0, -.14)), operator),
 'guard': (800, dict(sex='male', H=1.88, eth={A: .5, C: .5}, old=.3, muscle=.85, weight=.75), dict(SUIT, skin='7c553f', hair='17120f', puff=.005, top='141518', shirt='141518'), P_(handL=(-.03, -.56, .16), handR=(.03, -.53, .17), elbowL=(.9, -.4, -.2), elbowR=(-.9, -.4, -.2), curl=.6, footL=(.18, 0, 0), footR=(-.18, 0, 0)), guard),
 'coach': (3600, dict(sex='male', H=1.77, eth={C: 1}, old=.45, muscle=.6, weight=.65), dict(skin='c09078', hair='5c5148', cap='8a8a8a', capteam=1, top='8a8a8a', sleeve='short', bottom='1b1c21'), P_(pelvis=(.40, 0, -.10), lean=.25, bend=.12, footL=(.20, 0, .22), footR=(-.16, .02, -.34), toeR=(-.1, .7), kneeL=(.3, .5, 1), kneeR=(-.2, -.3, 1), handR=(-.16, -.14, .40), handL=(.30, -.10, .44), rollL=-.8, curlL=.15, curlR=.75, head=(0, -.35)), coach),
 'cutman': (3600, dict(sex='male', H=1.80, eth={A: .7, C: .3}, old=.5, muscle=.55, weight=.6), dict(skin='6d4934', hair=None, top='8a8a8a', sleeve='short', bottom='1b1c21'), P_(pelvis=(.90, 0, -.18), lean=.38, bend=.22, handR=(-.06, 1.19, .50), handL=(.10, 1.24, .46), absL=1, absR=1, curlR=.75, curlL=.35, elbowR=(-.9, -.4, 0), elbowL=(.9, -.4, 0), head=(0, .30), footL=(.20, 0, .10), footR=(-.18, 0, -.16)), cutman),
 'second': (3000, dict(sex='male', H=1.75, eth={C: .5, S: .5}, old=.15, muscle=.6, weight=.5), dict(skin='b98a6e', hair='1c1612', top='8a8a8a', sleeve='short', bottom='1b1c21'), P_(lean=.2, bend=.26, handL=(.05, 1.08, .36), handR=(-.17, 1.06, .34), absL=1, absR=1, curlL=.6, curlR=.8, head=(0, .3), footL=(.15, 0, .06), footR=(-.15, 0, -.05)), second),
}
# What the corner teams do besides: the same people, posed again. Only the points move (the renderer blends between them), so every one has the same mesh as the pose above.
def also(name, **k): return {**STAFF[name][3], **k}
MOVES = {
 'coach': [also('coach', handL=(.13, .02, .50), handR=(-.20, -.22, .36), curlL=.1, rollL=-.3, lean=.34, head=(0, -.30)),            # makes his point with an open hand
           also('coach', handL=(.13, -.03, .27), handR=(-.12, -.05, .26), elbowL=(.7, -1, 0), elbowR=(-.7, -1, 0), curlL=.95, rollL=0, lean=.20, twist=.12, head=(0, -.32)),   # hands up, like this
           also('coach', handL=(.34, -.36, .36), handR=(-.14, -.30, .40), curlL=.3, lean=.42, bend=.2, head=(0, -.42))],         # leans in, low and quiet
 'cutman': [also('cutman', handR=(-.03, 1.21, .48), handL=(.12, 1.22, .45), head=(.05, .34)),                                       # the other end of the cut
            also('cutman', lean=.10, bend=.10, pelvis=(.98, 0, -.24), footL=(.17, 0, .02), footR=(-.13, 0, -.30), handR=(-.05, 1.10, .10), handL=(.07, 1.06, .09), elbowR=(-1, -.3, -.2), elbowL=(1, -.3, -.2), head=(0, .24), curlL=.6),        # stands back and looks at it
            also('cutman', handL=(.02, 1.30, .47), handR=(-.22, 1.12, .22), curlL=.25, elbowL=(.9, -.6, 0), head=(.05, .30))],      # presses with the other hand
 'second': [also('second', handL=(.07, 1.17, .30), handR=(-.15, 1.12, .32), head=(0, .22)),                                         # ice, higher
            also('second', lean=.34, bend=.34, handL=(.12, 1.10, .40), handR=(-.17, 1.10, .38), head=(.25, .42)),                    # over his shoulder, says something
            also('second', lean=.10, bend=.12, handL=(.17, 1.02, .34), handR=(-.17, 1.02, .34), head=(-.15, .15))],                  # looks across at the other corner
}
STAND = P_(lean=0)

SIMPLIFY = """
import { MeshoptSimplifier as S } from '%s/node_modules/three/examples/jsm/libs/meshopt_simplifier.module.js'; import { readFileSync, writeFileSync } from 'node:fs';
await S.ready; S.useExperimentalFeatures = true; const d = process.argv[2], L = JSON.parse(readFileSync(d + '/list.json', 'utf8'));
for (const [i, target] of L) { const f = (n) => { const b = readFileSync(`${d}/${i}.${n}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }; const p = new Float32Array(f('p')), a = new Float32Array(f('a')), t = new Uint32Array(f('t'));
  const [r, e] = S.simplifyWithAttributes(t, p, 3, a, 4, [.35, .35, .35, .5], null, target * 3, .2, ['Prune']); writeFileSync(`${d}/${i}.o`, Buffer.from(r.buffer, r.byteOffset, r.byteLength)); }
""" % ROOT

def main(only=None):
    os.makedirs(OUT, exist_ok=True); jobs = []; people = {}
    def body(q): key = json.dumps(q, sort_keys=True); people.setdefault(key, None); people[key] = people[key] or person(**q); return people[key]
    for i, (q, L, poses) in enumerate(CROWD):
        for j, name in enumerate(poses):
            extra = {'phone': phone, 'film': phone, 'drink': cup}.get(name); jobs.append((f'crowd{i}_{j}', 400, dress(body(q), CROWD_POSES[name], L, extra)))
    for name, (n, q, L, P, props) in STAFF.items(): jobs.append((name, n, dress(body(q), P, L, props)))
    more = {name: [dress(body(STAFF[name][1]), P, STAFF[name][2], STAFF[name][4])[0] for P in L] for name, L in MOVES.items()}
    with tempfile.TemporaryDirectory() as d:
        lst = []
        for i, (name, n, (v, c, m, t)) in enumerate(jobs):
            # weld by position, colour and part so the simplifier sees one skin
            key = np.concatenate([np.round(v * 2e4), np.round(c * 200), m[:, None]], 1).astype(np.int64); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); t = inv[t]; t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]; v, c, m = v[first], c[first], m[first]; more.update({name: [q[first] for q in more[name]]} if name in more else {}); jobs[i] = (name, n, (v, c, m, t))
            np.asarray(v, np.float32).tofile(f'{d}/{i}.p'); np.concatenate([c, m[:, None] / 4], 1).astype(np.float32).tofile(f'{d}/{i}.a'); t.astype(np.uint32).tofile(f'{d}/{i}.t'); lst.append([i, n])
        json.dump(lst, open(f'{d}/list.json', 'w')); open(f'{d}/s.mjs', 'w').write(SIMPLIFY); subprocess.run(['node', f'{d}/s.mjs', d], check=True); subprocess.run(['g++', '-O3', '-o', f'{d}/ao', f'{os.path.dirname(os.path.abspath(__file__))}/ao.cpp'], check=True)
        blob, meta = b'', {}
        for i, (name, n, (v, c, m, t)) in enumerate(jobs):
            o = np.fromfile(f'{d}/{i}.o', np.uint32).reshape(-1, 3); ids, inv = np.unique(o, return_inverse=True); o = inv.reshape(-1, 3); v, c, m = v[ids], c[ids], m[ids]; nn = normals(v, o)
            # light from above is shaded by the body itself: baked once, because these people hardly move
            fl = np.array([[-3, 0, -3], [3, 0, -3], [3, 0, 3], [-3, 0, 3]]); vv = np.concatenate([v, fl]).astype(np.float32); no = np.concatenate([nn, np.tile([0, 1., 0], (4, 1))]).astype(np.float32); tt = np.concatenate([o, [[len(v), len(v) + 2, len(v) + 1], [len(v), len(v) + 3, len(v) + 2]]]).astype(np.uint32)
            vv.tofile(f'{d}/v'); no.tofile(f'{d}/n'); tt.tofile(f'{d}/q'); subprocess.run([f'{d}/ao', f'{d}/v', f'{d}/n', f'{d}/q', f'{d}/r', '96', '.9'], check=True); ao = np.clip(np.fromfile(f'{d}/r', np.float32)[:len(v)], 0, 1)
            lo, hi = v.min(0), v.max(0); pos = np.round((v - lo) / (hi - lo) * 65535).astype(np.uint16); octn = np.round(nn * 127).astype(np.int8)
            meta[name] = dict(v=len(v), t=len(o), lo=lo.round(4).tolist(), hi=hi.round(4).tolist()); blob += pos.tobytes() + octn.tobytes() + np.round(np.concatenate([c, ao[:, None]], 1) * 255).astype(np.uint8).tobytes() + m.astype(np.uint8).tobytes(); blob += b'\0' * (-len(blob) % 2) + o.astype(np.uint16).tobytes()
            for q in more.get(name, []):  # every further pose: how far each point goes from the first, and which way it then faces
                q = q[ids]; far = float(np.abs(q - v).max()); meta[name].setdefault('far', []).append(round(far, 4)); blob += np.round((q - v) / far * 32767).astype(np.int16).tobytes() + np.round(normals(q, o) * 127).astype(np.int8).tobytes(); blob += b'\0' * (-len(blob) % 2)
            np.savez(f'/tmp/arena/people/{name}.npz', v=v, n=nn, c=c, ao=ao, t=o)
        open(f'{OUT}/people.bin', 'wb').write(blob); json.dump(meta, open(f'{OUT}/people.json', 'w'), separators=(',', ':')); print(len(jobs), 'figures', sum(q['t'] for q in meta.values()), 'triangles', len(blob) // 1024, 'KB'); import gzip; print('gz', len(gzip.compress(blob)) // 1024)
if __name__ == '__main__': main()
