"""Brings the people of our other game, MMAnager, over. They are built on the same MakeHuman body as ours, point for point, so what was sculpted and painted there can be laid onto our skin:
the sculpted muscle as a height per skin point, and the finished skin sheets (relief, shading, tone, blood, oil, hair) read off his layout and written onto ours.
MMANAGER points at a checkout of that repository, MH_DATA at MakeHuman's data. Used by creator.py; nothing here is needed to play."""
import os, sys
import numpy as np
MM = os.environ.get('MMANAGER', '/home/claude/austinb-hub/mmanager'); NB = 13380; HERE = os.path.dirname(os.path.abspath(__file__)); TMP = os.environ.get('HEADKICKED_TMP', '/tmp/hk')
_studio = None
def studio():
    """His own scripts, run as they are. They look for their textures in ./tex and have modules called like ours (mh, bodies ...), so they are loaded in a corner of their own."""
    global _studio
    if _studio: return _studio
    import shutil, importlib
    w = f'{TMP}/mmanager'; os.makedirs(w + '/tex', exist_ok=True)
    for f in ('head_h', 'body_n', 'body_d', 'body_h', 'head_n', 'head_d', 'folds_n'): shutil.copy(f'{MM}/assets/characters/{f}.png', f'{w}/tex/{f}.png')
    os.environ['MAKEHUMAN'] = os.path.dirname(os.path.dirname(os.environ.get('MH_DATA', '/home/claude/assets_src/mh/makehuman/data'))); here = os.getcwd(); names = ('mh', 'people', 'paths', 'sculpt', 'rigdef', 'glb', 'bake_noise', 'bvh'); ours = {n: sys.modules.pop(n) for n in names if n in sys.modules}
    sys.path.insert(0, f'{MM}/tools/characters'); os.chdir(w)
    try: P = importlib.import_module('people'); P.glb = importlib.import_module('glb'); noise = importlib.import_module('bake_noise')
    finally:
        os.chdir(here); sys.path.remove(f'{MM}/tools/characters')
        for n in names: sys.modules.pop(n, None)
        sys.modules.update(ours)
    sys.modules['bake_noise'] = noise  # he asks for it again while he sews
    _studio = P; return P

_height = None
def height():
    """Sculpted muscle, metres along the normal of each of our skin points."""
    global _height
    if _height is None: P = studio(); _height = P.Shapes(P.FIT, {}, {}, {}).D[:NB].copy()
    return _height

def sheet(name):
    from PIL import Image
    return np.asarray(Image.open(f'{MM}/assets/characters/{name}.png')).astype(np.float32) / 255
def look(im, u, v):
    """Reads a sheet at (u, v), v downwards, between its pixels."""
    H, W = im.shape[:2]; x = np.clip(u * W - .5, 0, W - 1.001); y = np.clip(v * H - .5, 0, H - 1.001); i, j = x.astype(int), y.astype(int); f, g = (x - i), (y - j)
    if im.ndim == 3: f, g = f[:, None], g[:, None]
    return (im[j, i] * (1 - f) + im[j, i + 1] * f) * (1 - g) + (im[j + 1, i] * (1 - f) + im[j + 1, i + 1] * f) * g

def carry(S):
    """Everything on his sheets, per texel of ours (S = skins.py): slopes of the finest relief against our own mesh along u and v, shading, tone, blood, oil, palm, lips, hair on head, chin and brow, hair on the body, and whether the texel is on the head sheet."""
    P = studio(); B = P.B; q = B.f[B.faces('body')]; t = B.ft[B.faces('body')]; assert (q == S.QUADS).all(), 'the two games no longer share a mesh'
    sh = P.Shapes(P.FIT, {}, {}, {}); v0 = sh.v[:NB] + P.normals(sh.v, q)[:NB] * sh.D[:NB, None]
    # which triangle each of our texels lies in, and from that where it is on his layout
    tri = np.concatenate([t[:, [0, 1, 2]], t[:, [0, 2, 3]]]); own = {}; 
    idx = S.texel_tri; uv = (B.vt[tri[idx]] * S.TW[..., None]).sum(1); c = B.vt[tri[idx]].mean(1); head = (c[:, 0] > .64) & (c[:, 0] > 0) & (c[:, 1] > .145) & (c[:, 1] < .82)
    # his finest normals, turned into directions in space with the frame his game draws them in
    f1, t1 = P.f1, P.t1; p1 = sh.lv1(sh.v); n1 = P.normals(p1, f1); out = {}; N = np.zeros((len(idx), 3)); A = np.zeros((len(idx), 4), np.float32); D = np.zeros((len(idx), 4), np.float32); H = np.zeros((len(idx), 3), np.float32); F = np.zeros(len(idx), np.float32)
    import cv2
    for part in (False, True):
        fs = P.HEADF if part else ~P.HEADF; f = P.tris(f1[fs]); ft = P.tris(t1[fs]); vi, ti, G = P.weld_uv(f, ft); u1 = (P.huv if part else P.buv)(P.UV1[ti]); pos, nor = p1[vi], n1[vi]; T = P.glb.tangents(pos, nor, u1, G); sz = 2048
        at = np.concatenate([nor, T], 1).astype(np.float32); import ctypes, subprocess
        so = f'{TMP}/ras.so'
        if not os.path.exists(so): subprocess.check_call(['gcc', '-O3', '-shared', '-fPIC', f'{MM}/tools/characters/ras.c', '-o', so, '-lm'])
        R = ctypes.CDLL(so); fp = np.ctypeslib.ndpointer(np.float32, flags='C'); up = np.ctypeslib.ndpointer(np.uint8, flags='C'); R.ras.argtypes = [ctypes.c_int, fp, fp, ctypes.c_int, ctypes.c_int, ctypes.c_int, fp, up]; R.grow.argtypes = [fp, up, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int]
        im = np.zeros((sz, sz, 7), np.float32); m = np.zeros((sz, sz), np.uint8); R.ras(len(G), np.ascontiguousarray((u1[G] * sz).reshape(-1, 6).astype(np.float32)), np.ascontiguousarray(at[G].reshape(-1, 21)), 7, sz, sz, im, m); R.grow(im, m, 7, sz, sz, 6)
        nm = sheet(('head' if part else 'body') + '_n'); x = nm[..., :2] * 2 - 1; z = np.sqrt(np.clip(1 - (x ** 2).sum(-1), .02, 1)); g = im[..., :3]; tt = im[..., 3:6]; b = np.cross(g, tt) * np.where(im[..., 6:7] < 0, -1, 1)
        w = tt * x[..., :1] + b * x[..., 1:2] + g * z[..., None]; w = cv2.GaussianBlur(w.astype(np.float32), (0, 0), .6)
        k = head == part; U = uv[k]; hu, hv = ((U[:, 0] - P.HU0) / P.HU, 1 - (U[:, 1] - P.HV0) / P.HV) if part else (U[:, 0], 1 - U[:, 1])
        N[k] = look(w, hu, hv); A[k, 0] = look(nm[..., 2], hu, hv); D[k] = look(sheet(('head' if part else 'body') + '_d'), hu, hv)
        if part: H[k] = look(sheet('head_h'), hu, hv)
        else: F[k] = look(sheet('body_h'), hu, hv)
    N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
    # against our own coarse surface: its smooth normal, and the way u and v run along it
    n0 = P.normals(v0, q); I = S.interp; g = I(n0); g /= np.linalg.norm(g, axis=1, keepdims=True); V = len(S.UV); of = np.zeros(V, int); of[S.TUV.ravel()] = S.TRI.ravel(); pos = v0[of]; nor = n0[of]; T = P.glb.tangents(pos, nor, S.UV, S.TUV); Bv = np.cross(nor, T[:, :3])
    e1, e2 = pos[S.TUV[:, 1]] - pos[S.TUV[:, 0]], pos[S.TUV[:, 2]] - pos[S.TUV[:, 0]]; d1, d2 = S.UV[S.TUV[:, 1]] - S.UV[S.TUV[:, 0]], S.UV[S.TUV[:, 2]] - S.UV[S.TUV[:, 0]]; r = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]; tv = (e2 * d1[:, :1] - e1 * d2[:, :1]) * np.sign(r)[:, None]; acc = np.zeros((V, 3))
    for c_ in range(3): np.add.at(acc, S.TUV[:, c_], tv)
    Bv *= np.where((Bv * acc).sum(1) < 0, -1, 1)[:, None]; J = lambda a: (a[S.TUV[idx]] * S.TW[..., None]).sum(1); Tt, Bb = J(T[:, :3]), J(Bv); Tt /= np.linalg.norm(Tt, axis=1, keepdims=True) + 1e-9; Bb /= np.linalg.norm(Bb, axis=1, keepdims=True) + 1e-9
    d = np.maximum((N * g).sum(1), .25); slope = np.stack([(N * Tt).sum(1) / d, (N * Bb).sum(1) / d], 1)
    return dict(slope=slope.astype(np.float32), ao=A[:, 0], tone=D[:, 0], blood=D[:, 1], rough=D[:, 2], palm=np.where(head, 0, D[:, 3]), lip=np.where(head, D[:, 3], 0), scalp=H[:, 0], beard=H[:, 1], brow=H[:, 2], fur=F, head=head)

def at_verts(S):
    """His hairline and the edge of his beard at each of our drawn skin vertices."""
    C = carry(S); a, b = S.image(C['scalp']), S.image(C['beard']); i = np.clip((S.UV * S.SIZE).astype(int), 0, S.SIZE - 1); return a[i[:, 1], i[:, 0]], b[i[:, 1], i[:, 0]]

def clothes(v, WR, names):
    """His shirt, trousers and shoes, cut for a body `v` of ours (all 19158 points, metres), light enough for a browser. WR: our bones per skin point. Per garment: points, uv on the sheet of crew_sheet(), triangles, weights, looseness, and the skin points it covers."""
    import fast_simplification as fs; from scipy.spatial import cKDTree
    P = studio(); q = P.B.f[P.B.faces('body')]
    class Man: pass
    sh = Man(); sh.v = v.copy(); sh.D = np.zeros(P.M1.shape[0]); sh.R = P.rest(sh.v); sh.d = {}; sh.body = []; sh.face = []; out = {}; b = v[:NB]; nb = P.normals(v, q)[:NB]; H = sh.R[P.BI['hips'], 1, 3] / .955; tree = cKDTree(b)
    arm = lambda p: np.where(p[:, 0] > 0, P.limbt(sh, p, 'uarm_l', 'farm_l'), P.limbt(sh, p, 'uarm_r', 'farm_r'))
    def piece(name, pos, F, rp, keep, box, sleeve=None, cover=None, slack=.5):
        p = np.asarray(pos(sh.v)); p, F2 = fs.simplify(p.astype(np.float32), F.astype(np.int32), target_reduction=1 - keep / len(F)); u = np.unique(F2, return_inverse=True); p, F2 = p[u[0]].astype(float), u[1].reshape(-1, 3)
        src = np.asarray(pos(sh.v)); at = p.copy() if name == 'shirt' else rp[cKDTree(src).query(p)[1]]  # where on the standing body each point sits; lettering on a shirt goes by the shirt
        x0, y0, x1, y1 = box; sl = np.zeros(len(p), bool) if sleeve is None else sleeve(at); ang = np.arctan2(at[:, 0], at[:, 2]) / (2 * np.pi) + .5; lo, hi = at[:, 1].min(), at[:, 1].max(); V, U, T, seen = [], [], [], {}
        for f in F2:
            s_ = sl[f].sum() >= 2; a = ang[f].copy(); a = np.where(a.max() - a < .5, a, a + 1) if np.ptp(a) > .5 else a
            tri = []
            for i, aa in zip(f, a):
                k = (int(i), bool(s_), round(float(aa), 4)); j = seen.get(k)
                if j is None: j = seen[k] = len(V); V.append(i); U.append([x0 + (x1 - x0) * ((.02 + .40 * aa) if name != 'shirt' else (.02 + .80 * aa) if not s_ else .02 + .8 * aa), (y1 - (y1 - y0) * (at[i, 1] - lo) / (hi - lo))])
                tri.append(j)
            T.append(tri)
        V = np.array(V); p = p[V]; at = at[V]; T = np.array(T); d, i = tree.query(p, k=10); w = 1 / (d + .008) ** 2; w[np.sign(b[i][:, :, 0]) * np.sign(p[:, None, 0]) * (np.abs(p[:, None, 0]) > .012) < 0] *= .01; w /= w.sum(1, keepdims=True); W = np.einsum('nk,nkj->nj', w, WR[i])
        if name == 'shirt': # loose cloth bends over a wide stretch, not from one point to the next: a raised arm crumpled it at the shoulder
            import scipy.sparse as sp; n0 = F2.max() + 1; e = np.concatenate([F2[:, [0, 1]], F2[:, [1, 2]], F2[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]]); A = sp.csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n0, n0)); A.data[:] = 1; A = sp.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A
            G = np.zeros((n0, W.shape[1])); G[V] = W
            for _ in range(14): G = .5 * G + .5 * (A @ G)
            W = G[V]
        out[name] = dict(v=p, uv=np.array(U), t=T, w=W, at=at, cover=cover, slack=slack, lo=lo, hi=hi); print(name, len(p), 'points', len(T), 'triangles')
    T_ = arm(b); aw = sum(WR[:, i] for i, x in enumerate(names) if x[:-1] in ('uarm', 'uarmT', 'farm', 'farmT', 'hand') or x[0] == 'f' and x[1].isdigit()); ny = sh.R[P.BI['neck'], 1, 3]
    def under(cloth, F, rough):
        """Skin that lies well inside the openings of a garment: nearest to cloth that is not at an edge, and a finger away from every edge."""
        e = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1); u, c = np.unique(e, axis=0, return_counts=True); rim = np.zeros(len(cloth), bool); rim[np.unique(u[c == 1])] = True; print('  openings:', rim.sum(), 'points'); _, i = cKDTree(cloth).query(b); d = cKDTree(cloth[rim]).query(b)[0]; return rough | (~rim[i] & (d > .016) & (T_ < .57) & (b[:, 1] < ny + .015) & ((np.hypot(b[:, 0], b[:, 2] - sh.R[P.BI['neck'], 2, 3]) > .105) | (b[:, 1] < ny - .085)) & (b[:, 1] > .9 * H))
    pos, F, W, rp = P.shirt(sh, sleeve=.62, hem=.95, loose=True); piece('shirt', pos, F, rp, 7600, (0, 0, .5, .62), lambda a: np.abs(a[:, 0]) > .205, under(np.asarray(pos(sh.v)), F, np.where(aw > .5, T_ < .57, (b[:, 1] < ny - .075) & (b[:, 1] > .97 * H))), .55)
    pos, F, W, rp = P.pants(sh); piece('trousers', pos, F, rp, 5400, (.5, 0, 1, .62), None, (b[:, 1] < 1.02 * H) & (b[:, 1] > .10) & (aw < .3), .45)
    s = P.shoes(sh); piece('shoes', s.pos, s.f, s.rp, 2600, (0, .66, .5, 1), None, b[:, 1] < .115, 0.)
    return out
def crew_sheet(pieces, size=1024):
    """One sheet for everything the crew wears: R how light the cloth is (its folds), G its height, B where something pale is printed: piping and REFEREE, which only the referee's shirt shows."""
    import cv2; folds = sheet('folds_n'); badge = sheet('ref_back'); weave = np.asarray(cv2.imread(f'{MM}/assets/textures/cloth_n.png'))[..., 2].astype(np.float32) / 255 if os.path.exists(f'{MM}/assets/textures/cloth_n.png') else np.zeros((4, 4), np.float32) + .5
    im = np.zeros((size, size, 3), np.float32); im[...] = (.8, .5, 0); y, x = (np.mgrid[0:size, 0:size] + .5) / size
    for name, (x0, y0, x1, y1), wide in (('shirt', (0, 0, .5, .62), .80), ('trousers', (.5, 0, 1, .62), .40)):
        m = (x >= x0) & (x < x1) & (y >= y0) & (y < y1); q = pieces[name]; a = ((x[m] - x0) / (x1 - x0) - .02) / wide; h = q['hi'] - (y[m] - y0) / (y1 - y0) * (q['hi'] - q['lo']); u = (a - .5) * 2 * np.pi * .17; f = folds[np.clip(((h * 1.25 + .31) % 1) * folds.shape[0], 0, folds.shape[0] - 1).astype(int), np.clip(((u * 1.9) % 1) * folds.shape[1], 0, folds.shape[1] - 1).astype(int)]
        im[m, 0] = .74 + .5 * f[:, 2]; im[m, 1] = f[:, 2]
        if name == 'shirt': # his lettering across the shoulder blades and small on the chest, his piping down the sides
            X = np.sin((a - .5) * 2 * np.pi); back = np.cos((a - .5) * 2 * np.pi) < 0; top = q['hi']; bx, by = .5 - X * .60, (top - .125 - h) / .062; on = back & (bx > 0) & (bx < 1) & (by > 0) & (by < 1); mb = np.zeros(m.sum()); mb[on] = badge[(by[on] * (badge.shape[0] - 1)).astype(int), (bx[on] * (badge.shape[1] - 1)).astype(int)]; im[m, 2] = mb
    shoe = (y >= .66) & (x < .5); im[shoe, 0] = .9; im[shoe, 1] = .5; low = shoe & (y > .66 + .34 * .86); im[low, 2] = .8
    return im
