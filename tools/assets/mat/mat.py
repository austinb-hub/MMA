"""
The mat of the cage. Takes what print.mjs has printed and gives it its years: public/assets/arena/
  mat.avif    4096  what is printed, rubbed thin where men work
  wear.avif   2048  what lies on top of it: grime, sweat, scuffs, feet, seams. Multiplied in; 200 of 255 changes nothing
  folds.avif  2048  how the cloth lies: slope to the right (R) and down (G), 128 = flat
  posts.avif        the corner pads
Frame of all of them: u right, v towards the broadcast camera, 10.2 m across.
  node tools/assets/mat/print.mjs /tmp/mat && node tools/assets/mat/posts.mjs /tmp/mat && python3 tools/assets/mat/mat.py /tmp/mat
"""
import sys, os, numpy as np, cv2
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
src = sys.argv[1] if len(sys.argv) > 1 else '/tmp/mat'; here = os.path.dirname(os.path.abspath(__file__)); out = os.path.join(here, '../../../public/assets/arena')
SPAN, A = 10.2, 4.57; rng = np.random.default_rng(11)
F = np.float32
def grid(S):
    q = ((np.arange(S, dtype=F) + 0.5) / S - 0.5) * SPAN; return np.meshgrid(q, q)
def noise(S, cells, seed, octaves=1, ax=1.0, ay=1.0):
    """Smooth noise, about -1..1, `cells` to the whole width; ax, ay stretch it."""
    r = np.random.default_rng(seed); t = np.zeros((S, S), F); a = 1.0; n = 0.0
    for o in range(octaves):
        cx, cy = max(2, int(cells * ax * 2 ** o)), max(2, int(cells * ay * 2 ** o)); g = r.standard_normal((min(cy, S) + 3, min(cx, S) + 3)).astype(F)
        t += a * cv2.resize(g, (S, S), interpolation=cv2.INTER_CUBIC); n += a * a; a *= 0.55
    return t / (1.35 * n ** 0.5)
def step(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def octa(U, V):
    """Distance to the fence, metres, positive inside."""
    d = np.full(U.shape, 1e9, F)
    for i in range(8): t = i * np.pi / 4; d = np.minimum(d, A - (U * F(np.sin(t)) + V * F(np.cos(t))))
    return d
def streaks(S, seed, length, wide, share):
    """Rubbing marks: specks dragged a little way, each patch of the mat in its own direction."""
    r = np.random.default_rng(seed); out = np.zeros((S, S), F); way = noise(S, 5, seed + 1, 2); patch = noise(S, 9, seed + 2, 2); N = 7
    for i in range(N):
        a = np.pi * (i + r.random() * 0.8) / N; sp = np.zeros((S, S), F); n = int(S * S * share / N); sp[r.integers(0, S, n), r.integers(0, S, n)] = r.random(n).astype(F) ** 2
        L = int(length * (0.6 + r.random() * 0.8)) | 1; k = np.zeros((L, L), F); c = L // 2; cv2.line(k, (int(c - np.cos(a) * c), int(c - np.sin(a) * c)), (int(c + np.cos(a) * c), int(c + np.sin(a) * c)), 1.0, 1, cv2.LINE_AA); k *= cv2.GaussianBlur(np.pad(np.ones((L - 2 * (L // 4), L - 2 * (L // 4)), F), L // 4), (0, 0), L / 7)[:L, :L]; k /= k.sum()
        m = cv2.GaussianBlur(cv2.filter2D(sp, -1, k, borderType=cv2.BORDER_REFLECT), (0, 0), wide); m /= np.percentile(m, 99.7) + 1e-9; w = step(0.35, 0.0, np.abs(((way * 2.2 + i / N * 3) % 1) - 0.5)); out = np.maximum(out, np.clip(m, 0, 1.3) * w)
    return out * step(-0.5, 0.7, patch)
def foot(S, img, x, y, yaw, left, power, size=0.255):
    """A bare sole: heel, outer edge, ball, five toes."""
    p = S / SPAN; m = int(size * p * 0.75); q = np.arange(-m, m + 1, dtype=F) / p / size; X, Y = np.meshgrid(q, q); c, s = np.cos(yaw), np.sin(yaw); a = (X * c + Y * s) * (1 if left else -1); b = -X * s + Y * c; t = np.zeros_like(a)
    for cx, cy, rx, ry, k in [(0.0, 0.36, 0.115, 0.13, 1.0), (-0.055, 0.12, 0.065, 0.24, 0.55), (-0.01, -0.17, 0.17, 0.125, 1.0), (0.125, -0.375, 0.062, 0.075, 0.95), (0.035, -0.40, 0.040, 0.050, 0.8), (-0.040, -0.375, 0.036, 0.045, 0.75), (-0.105, -0.335, 0.034, 0.041, 0.7), (-0.160, -0.28, 0.032, 0.037, 0.65)]: t = np.maximum(t, k * step(1.12, 0.72, np.hypot((a - cx) / rx, (b - cy) / ry)))
    i, j = int((y / SPAN + 0.5) * S), int((x / SPAN + 0.5) * S)
    if i - m < 0 or j - m < 0 or i + m >= S or j + m >= S: return
    z = img[i - m:i + m + 1, j - m:j + m + 1]; np.maximum(z, t * power, out=z)

WIDE = 2.9; SEAMS = [(i + 0.5) * WIDE for i in range(-2, 2)]  # cloth runs from the far side to the near one, three widths and what is left at the sides; no seam goes through the middle

# ------------------------------------------------------------------ how it lies
S = 2048; U, V = grid(S); D = octa(U, V); p = S / SPAN; R = np.hypot(U, V); inside = step(-0.02, 0.05, D)
H = noise(S, 7, 1, 3) * 0.0016 + noise(S, 22, 2, 2, 1.0, 0.45) * 0.00055  # cloth over foam is never quite flat
for i in range(8):  # pulled tight over the edge at the posts: folds that fan out and die away
    t = (i + 0.5) * np.pi / 4; Rc = A / np.cos(np.pi / 8) - 0.30; x, y = U - np.sin(t) * Rc, V - np.cos(t) * Rc; r = np.hypot(x, y) + 1e-4; a = np.arctan2(x, y) - (t + np.pi); a = (a + np.pi) % (2 * np.pi) - np.pi; wob = noise(S, 6, 40 + i, 2)
    H += 0.0030 * np.sin(a * (9 + i % 3 * 2) + wob * 1.6 + i) * step(1.75, 0.15, r) * step(1.25, 0.6, np.abs(a)) * step(0.0, 0.25, r)
for i in range(8):  # and shallow ones along the fence, where men are held
    t = i * np.pi / 4; along = U * np.cos(t) - V * np.sin(t); H += 0.0011 * np.sin(along * 21 + noise(S, 9, 60 + i, 2) * 2.6) * step(1.0, 0.45, D) * step(0.42, 0.55, D) * step(1.9, 1.2, np.abs(along)) * (U * np.sin(t) + V * np.cos(t) > A - 1.05)
for q in SEAMS: d = np.abs(U - q + noise(S, 4, 70, 1) * 0.004); H += 0.0021 * step(0.030, 0.012, d) - 0.0030 * step(0.007, 0.002, d) + 0.0008 * step(0.004, 0.0015, np.abs(d - 0.019)) * (np.sin(V * 2 * np.pi / 0.011) > 0)
for gx in np.arange(-4.5, 4.6, 1.0): H -= 0.0008 * step(0.045, 0.0, np.abs(U - gx - 0.26))  # joints of the foam below
for gy in np.arange(-4, 4.1, 2.0): H -= 0.0008 * step(0.045, 0.0, np.abs(V - gy - 0.45))
H = cv2.GaussianBlur(H.astype(F), (0, 0), 0.9); gu = cv2.Sobel(H, cv2.CV_32F, 1, 0, ksize=3) * p / 8; gv = cv2.Sobel(H, cv2.CV_32F, 0, 1, ksize=3) * p / 8
folds = np.stack([128 + gu * 127 * 2.5, 128 + gv * 127 * 2.5, np.full_like(gu, 128)], -1)

# ------------------------------------------------------------------ what lies on it
work = step(3.4, 1.2, R + noise(S, 5, 90, 2) * 0.5); fence = step(1.35, 0.45, D)  # where men move, where they are held
W = np.ones((S, S), F); W *= 1 + 0.030 * noise(S, 5, 3, 4) + 0.022 * noise(S, 40, 4, 3); lane = np.floor(U / WIDE + 0.5).astype(int); W *= 1 + np.array([0.022, -0.026, 0.012, -0.012, 0.028, -0.018, 0.016], F)[np.clip(lane + 3, 0, 6)]
W *= 1 - 0.085 * work * (0.7 + 0.3 * noise(S, 8, 5, 3)) - 0.16 * step(0.9, 0.42, D) * (0.8 + 0.3 * noise(S, 11, 6, 3))
blot = step(0.55, 1.5, noise(S, 13, 7, 4)); W *= 1 - 0.10 * blot
tint = np.ones((S, S, 3), F) * W[..., None]
def stain(mask, rgb, k):
    global tint
    tint *= 1 - (mask * k)[..., None] * (1 - np.array(rgb, F))
for n in range(46):  # sweat that has dried: a pale middle and a darker rim
    a, d = rng.random() * 6.283, 3.7 * rng.random() ** 0.6; x, y, r = np.sin(a) * d, np.cos(a) * d, 0.10 + 0.34 * rng.random() ** 2; i0, i1 = [int(np.clip((v / SPAN + 0.5) * S, 0, S)) for v in (y - r * 1.7, y + r * 1.7)]; j0, j1 = [int(np.clip((v / SPAN + 0.5) * S, 0, S)) for v in (x - r * 1.7, x + r * 1.7)]
    sl = np.s_[i0:i1, j0:j1]; e = np.hypot(U[sl] - x, V[sl] - y) / r + 0.22 * NZ[sl] if n else None
    if n == 0: NZ = noise(S, 26, 8, 3); e = np.hypot(U[sl] - x, V[sl] - y) / r + 0.22 * NZ[sl]
    tint[sl] *= 1 - (0.050 * step(1.05, 0.6, e) + 0.065 * step(0.16, 0.0, np.abs(e - 0.97)))[..., None] * rng.uniform(0.5, 1.0) * np.array([0.8, 0.95, 1.15], F)
rub = streaks(S, 20, 41, 2.6, 0.012); drag = streaks(S, 24, 95, 4.6, 0.0016); pale = streaks(S, 28, 45, 3.0, 0.010); hair = streaks(S, 26, 23, 1.0, 0.02); busy = np.clip(0.18 + 0.82 * np.maximum(work, fence * 0.8), 0, 1)
stain(rub * busy, (0.36, 0.35, 0.34), 0.21); stain(drag * busy, (0.34, 0.33, 0.32), 0.24); stain(hair * busy, (0.4, 0.39, 0.38), 0.09); tint *= 1 + (pale * busy * 0.09)[..., None]
feet = np.zeros((S, S), F)
for n in range(150):
    a, d = rng.random() * 6.283, 3.75 * rng.random() ** 0.55; yaw = rng.random() * 6.283; x, y = np.sin(a) * d, np.cos(a) * d; w = rng.uniform(0.25, 1.0); foot(S, feet, x, y, yaw, True, w)
    if rng.random() > 0.35: b = rng.uniform(0.24, 0.42); foot(S, feet, x + np.cos(yaw) * b, y + np.sin(yaw) * b, yaw + rng.uniform(-0.5, 0.5), False, w * rng.uniform(0.6, 1))
feet = cv2.GaussianBlur(feet, (0, 0), 1.1) * step(-0.9, 0.7, noise(S, 90, 30, 2)); stain(feet, (0.52, 0.49, 0.46), 0.20)
shoe = streaks(S, 34, 51, 2.2, 0.0012); gate = np.zeros((S, S), F)
for q in (1, 5): t = q * np.pi / 4; gate = np.maximum(gate, step(1.3, 0.3, np.hypot(U - np.sin(t) * 3.9, V - np.cos(t) * 3.9)))
for q in (2, 6): t = q * np.pi / 4; gate = np.maximum(gate, 0.8 * step(1.3, 0.3, np.hypot(U - np.sin(t) * 3.6, V - np.cos(t) * 3.6)))
stain(shoe * gate, (0.12, 0.12, 0.13), 0.36)
old = np.zeros((S, S), F)
for n in range(17):  # blood that was scrubbed and stayed
    a, d = rng.random() * 6.283, 3.5 * rng.random() ** 0.6; r = 0.03 + 0.16 * rng.random() ** 2; e = np.hypot((U - np.sin(a) * d) * rng.uniform(0.7, 1.4), V - np.cos(a) * d) / r + 0.45 * NZ; old = np.maximum(old, step(1.0, 0.25, e) * rng.uniform(0.35, 1))
stain(old, (0.66, 0.42, 0.36), 0.30)
for q in SEAMS: d = np.abs(U - q); m = step(-0.7, 0.8, noise(S, 30, 71, 2)); tint *= 1 - (0.30 * step(0.007, 0.002, d) + 0.055 * step(0.05, 0.0, d) * m + 0.10 * step(0.0045, 0.002, np.abs(d - 0.019)) * (np.sin(V * 2 * np.pi / 0.026) > 0.1))[..., None]
tint *= 1 + (gu * 0.95 + gv * 0.60)[..., None] * inside[..., None]  # the little shade a fold has under any light
tint *= 1 + (rng.standard_normal((S, S)).astype(F) * 0.012)[..., None]
wear = tint * 200

# ------------------------------------------------------------------ the print, rubbed
B = 4096; P = cv2.imread(f'{src}/print.png')[..., :3][..., ::-1].astype(F); U4, V4 = grid(B); D4 = octa(U4, V4); R4 = np.hypot(U4, V4); cloth = np.array([170, 168, 162], F)
thread = noise(B, 520, 100, 1, 1.0, 0.16) * 0.5 + noise(B, 520, 101, 1, 0.16, 1.0) * 0.5; big = noise(B, 6, 102, 3); fine = noise(B, 130, 103, 3); lines = cv2.resize(np.maximum(streaks(S, 104, 61, 1.8, 0.004), 0.8 * streaks(S, 108, 27, 1.1, 0.010)), (B, B), interpolation=cv2.INTER_LINEAR)
use = 0.34 + 0.55 * step(3.6, 0.6, R4) + 0.25 * step(1.0, 0.5, D4) * step(0.38, 0.5, D4); level = use * 0.95 + 0.42 * big + 0.55 * fine + 0.50 * thread + 0.95 * lines * use
bare = np.clip(0.94 * step(1.30, 2.35, level) + 0.10 * step(0.2, 1.2, thread) + 0.05, 0, 1); bare *= np.where(D4 > 0.42, 1.0, 0.38)
P = P * (1 - bare[..., None]) + (cloth if True else 0) * bare[..., None] * np.where(D4 > 0.42, 1.0, 0.62)[..., None]; P *= (1 + 0.05 * thread * 0.5)[..., None]
os.makedirs(out, exist_ok=True)
def save(name, a, q, sub='4:4:4'): im = Image.fromarray(np.clip(a + 0.5, 0, 255).astype(np.uint8)); f = f'{out}/{name}.avif'; im.save(f, quality=q, subsampling=sub, speed=3); print(name, im.size, os.path.getsize(f) // 1024, 'KB'); return im
save('mat', P, 72); save('wear', wear, 70, '4:2:0'); save('folds', folds, 72); Image.open(f'{src}/posts.png').convert('RGB').resize((2048, 1024), Image.LANCZOS).save(f'{out}/posts.avif', quality=70, speed=3); print('posts', os.path.getsize(f'{out}/posts.avif') // 1024, 'KB')
full = P * cv2.resize(wear, (B, B))[..., :] / 200; Image.fromarray(np.clip(full, 0, 255).astype(np.uint8)).save(f'{src}/look.png', compress_level=1)
