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
    try: P = importlib.import_module('people'); P.glb = importlib.import_module('glb')
    finally:
        os.chdir(here); sys.path.remove(f'{MM}/tools/characters')
        for n in names: sys.modules.pop(n, None)
        sys.modules.update(ours)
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
