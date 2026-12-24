/**
 * A MAN IS A SOLID THING. His own skin, not a set of capsules: every part of him that moves as one piece (a forearm, the front half of the fingers, the small of
 * the back) carries a small block of distances, in the frame of its bone: how far each place is from the skin, negative inside. Two men are asked against each
 * other by taking points of the one's skin and looking them up in the other's blocks. Good to a few millimetres everywhere away from a joint's crease.
 *
 * Made once per body when it is loaded, from the points and weights the picture is drawn with, so it fits whoever somebody builds in the creator as well.
 */
import { type Vec, v3 } from '../core/q';
import type { Rig } from '../body/rig';

export interface Part {
  name: string; bone: number; /** a joint's own piece turns half way between this bone and the one above it, as the skin there does; else -1 */ half: number; /** 0-3: arm L, arm R, leg L, leg R; 4 trunk; 5 head */ limb: number; /** 0 above the hinge, 1 below it */ low: number;
  /** points of the skin, bind offsets from the bone's joint */ pts: Float32Array; /** which way the skin faces there */ nrm: Float32Array;
  /** the block: least corner, cell, counts, distances in metres; `at` its place in the texture */ lo: Vec; cell: number; n: [number, number, number]; d: Float32Array;
  /** ball round it, in the bone's frame */ mid: Vec; r: number;
}
export interface Solid { parts: Part[]; /** for each of the skin's points: the part it belongs to */ of: Uint8Array }
/** What the maker needs to know about a skin. */ export interface SkinIn { pos: ArrayLike<number>; tri: ArrayLike<number>; /** four bones and weights (0..255) a point */ bi: ArrayLike<number>; bw: ArrayLike<number>; /** how far what he wears stands off his skin there, metres */ thick?: Float32Array }

/** name: bones whose skin it is, bone it rides on, limb, below the hinge, distance between its points, cell of its block, how much thicker than skin it is dressed. */
const KINDS: [name: string, homes: RegExp, bone: string, limb: number, low: number, gap: number, cell: number, dress: number][] = [
  ['pelvis', /^(hips|glute[LR])$/, 'hips', 4, 0, 0.042, 0.016, 0.004], ['waist', /^spine1$/, 'spine1', 4, 0, 0.04, 0.016, 0.003], ['belly', /^spine[23]$/, 'spine2', 4, 0, 0.04, 0.016, 0], ['chest', /^chest$/, 'chest', 4, 0, 0.04, 0.016, 0], ['upper', /^(upper|clav[LR])$/, 'upper', 4, 0, 0.036, 0.016, 0], ['neck', /^neck$/, 'neck', 4, 0, 0.03, 0.014, 0], ['head', /^(head|jaw|eye[LR])$/, 'head', 5, 0, 0.03, 0.013, 0],
  ...(['L', 'R'] as const).flatMap((s, i): typeof KINDS => [
    ['uarm' + s, new RegExp(`^(delt|uarm|uarmT)${s}$`), 'uarm' + s, i, 0, 0.032, 0.013, 0], ['farm' + s, new RegExp(`^farmT?${s}$`), 'farm' + s, i, 1, 0.026, 0.012, 0], ['hand' + s, new RegExp(`^hand${s}$`), 'hand' + s, i, 1, 0.018, 0.009, 0.006], ['near' + s, new RegExp(`^f[2-5]1${s}$`), 'f31' + s, i, 1, 0.014, 0.008, 0.004], ['tips' + s, new RegExp(`^f[2-5][23]${s}$`), 'f32' + s, i, 1, 0.013, 0.008, 0.001], ['thumb' + s, new RegExp(`^f1[123]${s}$`), 'f12' + s, i, 1, 0.014, 0.008, 0.002],
    ['thigh' + s, new RegExp(`^thigh${s}$`), 'thigh' + s, 2 + i, 0, 0.038, 0.015, 0.003], ['shin' + s, new RegExp(`^shin${s}$`), 'shin' + s, 2 + i, 1, 0.032, 0.013, 0], ['foot' + s, new RegExp(`^(foot|toe)${s}$`), 'foot' + s, 2 + i, 1, 0.024, 0.011, 0]])];
/** The pieces round the joints: bone below, bone above, how far they reach (metres on a 1.80 m man), limb, below the hinge. */
const JOINTS: [name: string, bone: string, above: string, reach: number, limb: number, low: number, gap: number, dress: number][] = (['L', 'R'] as const).flatMap((s, i): typeof JOINTS => [['hip' + s, 'thigh' + s, 'hips', 0.125, 2 + i, 0, 0.034, 0.003], ['shoulder' + s, 'uarm' + s, 'upper', 0.095, i, 0, 0.026, 0], ['elbow' + s, 'farm' + s, 'uarm' + s, 0.055, i, 1, 0.022, 0], ['knee' + s, 'shin' + s, 'thigh' + s, 0.072, 2 + i, 1, 0.026, 0]]);
export const PARTS = [...KINDS.map((k) => k[0]), ...JOINTS.map((k) => k[0])];
/** How fast a part ends where it goes on as the next one. */ const end = (d: number): number => (d < 0 ? d * 8 : d);
/** Thirteen neighbours that a sweep has already been to. */ const WAY = [1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 0, -1, 1, 0, 1, 0, 1, -1, 0, 1, 0, 1, 1, 0, -1, 1, 1, 1, 1, -1, 1, 1, 1, -1, 1, -1, -1, 1];
/** Whose skin may bound a part besides its own: beyond that it is not him any more, it is his neighbour in another pose. */
const NEXT: Record<string, string[]> = { pelvis: ['waist', 'belly', 'thighL', 'thighR'], waist: ['pelvis', 'belly', 'thighL', 'thighR'], belly: ['waist', 'pelvis', 'chest'], chest: ['belly', 'upper'], upper: ['chest', 'neck', 'uarmL', 'uarmR'], neck: ['upper', 'head'], head: ['neck'], uarm: ['chest', 'upper', 'farm'], farm: ['uarm', 'hand'], hand: ['farm', 'near', 'thumb'], near: ['hand', 'tips'], tips: ['near'], thumb: ['hand'], thigh: ['pelvis', 'shin'], shin: ['thigh', 'foot'], foot: ['shin'] };

/** The mesh everybody shares, by point of the skin: the files have it by corner of the texture. */
export function weldSkin(s: { raw: { positions: number; verts: number }; index: ArrayLike<number>; of: ArrayLike<number>; bi: ArrayLike<number>; bw: ArrayLike<number> }): { tri: Uint32Array; bi: Uint8Array; bw: Uint8Array } {
  const n = s.raw.positions, tri = new Uint32Array(s.index.length), bi = new Uint8Array(n * 4), bw = new Uint8Array(n * 4); for (let i = 0; i < tri.length; i++) tri[i] = s.of[s.index[i]]; for (let v = 0; v < s.raw.verts; v++) for (let k = 0; k < 4; k++) { bi[s.of[v] * 4 + k] = s.bi[v * 4 + k]; bw[s.of[v] * 4 + k] = s.bw[v * 4 + k]; } return { tri, bi, bw };
}
export function makeSolid(rig: Rig, s: SkinIn): Solid {
  const N = s.pos.length / 3, P = s.pos, J = (n: string): Vec => { const i = rig.id[n] * 3; return v3(rig.rest[i], rig.rest[i + 1], rig.rest[i + 2]); }, of = new Uint8Array(N), nr = new Float32Array(N * 3), kindOf = Uint8Array.from(rig.names, (n) => KINDS.findIndex((k) => k[1].test(n)));
  for (let v = 0; v < N; v++) { let b = 0; for (let k = 1; k < 4; k++) if (s.bw[v * 4 + k] > s.bw[v * 4 + b]) b = k; of[v] = kindOf[s.bi[v * 4 + b]]; }
  for (let t = 0; t < s.tri.length; t += 3) { const i = s.tri[t] * 3, j = s.tri[t + 1] * 3, k = s.tri[t + 2] * 3, ax = P[j] - P[i], ay = P[j + 1] - P[i + 1], az = P[j + 2] - P[i + 2], cx = P[k] - P[i], cy = P[k + 1] - P[i + 1], cz = P[k + 2] - P[i + 2], x = ay * cz - az * cy, y = az * cx - ax * cz, z = ax * cy - ay * cx; for (const q of [i, j, k]) { nr[q] += x; nr[q + 1] += y; nr[q + 2] += z; } }
  for (let v = 0; v < N * 3; v += 3) { const l = Math.hypot(nr[v], nr[v + 1], nr[v + 2]) || 1; nr[v] /= l; nr[v + 1] /= l; nr[v + 2] /= l; }
  // skin that no one bone has to itself belongs to the joint it lies round
  const round = JOINTS.map(([, bone, , reach]) => ({ p: J(bone), r: reach * rig.k })); for (let v = 0; v < N; v++) { let top = 0; const by: Record<number, number> = {}; for (let k = 0; k < 4; k++) { const g = kindOf[s.bi[v * 4 + k]]; by[g] = (by[g] ?? 0) + s.bw[v * 4 + k]; top = Math.max(top, by[g]); } if (top > 215) continue; let at = -1, best = 0.92; round.forEach((q, i) => { const e = Math.hypot(P[v * 3] - q.p[0], P[v * 3 + 1] - q.p[1], P[v * 3 + 2] - q.p[2]) / q.r; if (e < best) { best = e; at = i; } }); if (at >= 0) of[v] = KINDS.length + at; }
  const kinds: (typeof KINDS[number])[] = [...KINDS, ...JOINTS.map(([name, bone, , , limb, low, gap, dress]): typeof KINDS[number] => [name, /^$/, bone, limb, low, gap, 0.013, dress])];
  const parts = kinds.map(([name, , bone, limb, low, gap, cell, dress], me): Part => {
    const o = J(bone), ball = me >= KINDS.length ? round[me - KINDS.length] : null, own: number[] = [], lo = v3(9, 9, 9), hi = v3(-9, -9, -9), side = /[LR]$/.test(name) ? name.slice(-1) : '', bare = side ? name.slice(0, -1) : name; for (let v = 0; v < N; v++) if (of[v] === me) { own.push(v); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[v * 3 + k]); hi[k] = Math.max(hi[k], P[v * 3 + k]); } }
    if (ball) for (let k = 0; k < 3; k++) { lo[k] = ball.p[k] - ball.r; hi[k] = ball.p[k] + ball.r; }
    const may = new Uint8Array(kinds.length); may[me] = 1; if (ball) may.fill(1); for (let i = KINDS.length; i < kinds.length; i++) may[i] = 1; for (const n of NEXT[bare] ?? []) { const i = PARTS.indexOf(/[LR]$/.test(n) || !side || PARTS.includes(n) ? n : n + side); if (i >= 0) may[i] = 1; }
    // where it ends: a plane through the joint, a little beyond it, across the bone
    const cuts: { p: Vec; n: Vec }[] = [], cut = (at: Vec, from: Vec, to: Vec, more: number): void => { const n = v3(to[0] - from[0], to[1] - from[1], to[2] - from[2]), l = Math.hypot(n[0], n[1], n[2]) || 1; for (let k = 0; k < 3; k++) n[k] /= l; cuts.push({ p: v3(at[0] + n[0] * more, at[1] + n[1] * more, at[2] + n[2] * more), n }); }, along = (a: string, b: string, up: number, dn: number): void => { cut(J(a), J(b), J(a), up); cut(J(b), J(a), J(b), dn); }, S = side, up = (y: number): void => { cuts.push({ p: v3(0, y, 0), n: v3(0, 1, 0) }); }, dn = (y: number): void => { cuts.push({ p: v3(0, y, 0), n: v3(0, -1, 0) }); };
    switch (bare) {
      case 'pelvis': up(J('spine1')[1] + 0.035); dn(J('thighL')[1] - 0.05); break; case 'waist': up(J('spine2')[1] + 0.03); dn(J('spine1')[1] - 0.03); break; case 'belly': up(J('chest')[1] + 0.025); dn(J('spine2')[1] - 0.035); break;
      case 'chest': case 'upper': if (bare === 'chest') { up(J('upper')[1] + 0.025); dn(J('chest')[1] - 0.025); } else { for (const q of ['L', 'R']) cut(J('uarm' + q), J('uarm' + q), J('farm' + q), 0.0); up(J('neck')[1] + 0.02); dn(J('upper')[1] - 0.025); } break;
      case 'neck': up(J('head')[1] + 0.01); dn(J('neck')[1] - 0.02); break; case 'head': break;
      case 'uarm': along('uarm' + S, 'farm' + S, -0.02, -0.005); break; case 'farm': along('farm' + S, 'hand' + S, -0.005, 0.012); break; case 'hand': cut(J('hand' + S), J('f31' + S), J('hand' + S), 0.015); cut(J('f31' + S), J('hand' + S), J('f31' + S), 0.008); break; case 'near': along('f31' + S, 'f32' + S, 0.008, 0.006); break; case 'tips': cut(J('f32' + S), J('f33' + S), J('f32' + S), 0.006); break; case 'thumb': break;
      case 'thigh': cut(J('thigh' + S), J('shin' + S), J('thigh' + S), -0.03); cut(J('shin' + S), J('thigh' + S), J('shin' + S), -0.005); break; case 'shin': along('shin' + S, 'foot' + S, -0.005, 0.02); break; case 'foot': up(J('foot' + S)[1] + 0.03); break;
    }
    const pad = 0.022 + dress; for (let k = 0; k < 3; k++) { lo[k] -= pad; hi[k] += pad; } const n: [number, number, number] = [0, 1, 2].map((k) => Math.max(3, Math.ceil((hi[k] - lo[k]) / cell) + 1)) as [number, number, number], d = new Float32Array(n[0] * n[1] * n[2]); let w = 0;
    // the nearest point of the skin to every cell: each point tells the cells round it, and those tell their neighbours, there and back
    const [nx, ny, nz] = n, near = new Int32Array(d.length).fill(-1), far = new Float32Array(d.length).fill(1e9), ask = (q: number, v: number, x: number, y: number, z: number): void => { const e = (P[v * 3] - lo[0] - x * cell) ** 2 + (P[v * 3 + 1] - lo[1] - y * cell) ** 2 + (P[v * 3 + 2] - lo[2] - z * cell) ** 2; if (e < far[q]) { far[q] = e; near[q] = v; } };
    for (let v = 0; v < N; v++) { const x = Math.floor((P[v * 3] - lo[0]) / cell), y = Math.floor((P[v * 3 + 1] - lo[1]) / cell), z = Math.floor((P[v * 3 + 2] - lo[2]) / cell); if (x < -1 || y < -1 || z < -1 || x >= nx || y >= ny || z >= nz) continue; for (let k = Math.max(0, z - 1); k < Math.min(nz, z + 3); k++) for (let j = Math.max(0, y - 1); j < Math.min(ny, y + 3); j++) for (let i = Math.max(0, x - 1); i < Math.min(nx, x + 3); i++) ask((k * ny + j) * nx + i, v, i, j, k); }
    for (let pass = 0; pass < 2; pass++) { const f = pass ? -1 : 1; for (let a = 0; a < nz; a++) { const z = pass ? nz - 1 - a : a; for (let b = 0; b < ny; b++) { const y = pass ? ny - 1 - b : b; for (let c = 0; c < nx; c++) { const x = pass ? nx - 1 - c : c, q = (z * ny + y) * nx + x; for (let m = 0; m < 13; m++) { const X = x - f * WAY[m * 3], Y = y - f * WAY[m * 3 + 1], Z = z - f * WAY[m * 3 + 2]; if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue; const v = near[(Z * ny + Y) * nx + X]; if (v >= 0 && v !== near[q]) ask(q, v, x, y, z); } } } } }
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, w++) {
      const px = lo[0] + x * cell, py = lo[1] + y * cell, pz = lo[2] + z * cell, at = near[w]; let g = 0.12;
      if (at >= 0) { const q = at * 3, f = (px - P[q]) * nr[q] + (py - P[q + 1]) * nr[q + 1] + (pz - P[q + 2]) * nr[q + 2], h = Math.sqrt(far[w]), flat = h < 0.012 ? 1 : Math.max(0, 1 - (h - 0.012) / 0.012); g = (f < 0 ? -1 : 1) * (h + (Math.abs(f) - h) * flat); if (!may[of[at]]) g = Math.max(0.01, Math.abs(g)); }
      // where a part ends inside the man is not a way out of him: it stays as deep as he is there until just before the end, and his next part goes on from there
      for (const q of cuts) g = Math.max(g, end((px - q.p[0]) * q.n[0] + (py - q.p[1]) * q.n[1] + (pz - q.p[2]) * q.n[2])); if (ball) g = Math.max(g, end(Math.hypot(px - ball.p[0], py - ball.p[1], pz - ball.p[2]) - ball.r)); d[w] = Math.min(0.12, g - dress);
    }
    // points of the skin, no two closer than `gap`
    const pick: number[] = [], seen = new Map<string, number[]>(); for (const v of own) { const kx = Math.floor(P[v * 3] / gap), ky = Math.floor(P[v * 3 + 1] / gap), kz = Math.floor(P[v * 3 + 2] / gap); let ok = true; for (let i = -1; i < 2 && ok; i++) for (let j = -1; j < 2 && ok; j++) for (let k = -1; k < 2 && ok; k++) for (const u of seen.get(`${kx + i},${ky + j},${kz + k}`) ?? []) if ((P[v * 3] - P[u * 3]) ** 2 + (P[v * 3 + 1] - P[u * 3 + 1]) ** 2 + (P[v * 3 + 2] - P[u * 3 + 2]) ** 2 < gap * gap) { ok = false; break; } if (!ok) continue; pick.push(v); const q = `${kx},${ky},${kz}`; (seen.get(q) ?? seen.set(q, []).get(q)!).push(v); }
    const pts = new Float32Array(pick.length * 3), nrm = new Float32Array(pick.length * 3); pick.forEach((v, i) => { for (let k = 0; k < 3; k++) { nrm[i * 3 + k] = nr[v * 3 + k]; pts[i * 3 + k] = P[v * 3 + k] - o[k] + nrm[i * 3 + k] * dress; } });
    for (let k = 0; k < 3; k++) lo[k] -= o[k]; const mid = v3(); for (let i = 0; i < pts.length; i++) mid[i % 3] += pts[i] / (pts.length / 3); let r = 0; for (let i = 0; i < pts.length; i += 3) r = Math.max(r, Math.hypot(pts[i] - mid[0], pts[i + 1] - mid[1], pts[i + 2] - mid[2])); return { name, bone: rig.id[bone], half: ball ? rig.id[JOINTS[me - KINDS.length][2]] : -1, limb, low, pts, nrm, lo, cell, n, d, mid, r };
  });
  return { parts, of };
}
/** How far a place in the part's own frame is from its skin; negative inside. Beyond the block it is simply far. `G` gets the way out. */
export const G = v3(); export function depthAt(p: Part, x: number, y: number, z: number, grad = false): number {
  const c = p.cell, [nx, ny, nz] = p.n, fx = (x - p.lo[0]) / c, fy = (y - p.lo[1]) / c, fz = (z - p.lo[2]) / c; if (fx < 0 || fy < 0 || fz < 0 || fx >= nx - 1 || fy >= ny - 1 || fz >= nz - 1) return 1;
  const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz), a = fx - i, b = fy - j, e = fz - k, d = p.d, o = (k * ny + j) * nx + i, s = nx, t = nx * ny, v0 = d[o], v1 = d[o + 1], v2 = d[o + s], v3_ = d[o + s + 1], w0 = d[o + t], w1 = d[o + t + 1], w2 = d[o + t + s], w3 = d[o + t + s + 1];
  const p0 = v0 + (v1 - v0) * a, p1 = v2 + (v3_ - v2) * a, q0 = w0 + (w1 - w0) * a, q1 = w2 + (w3 - w2) * a, m0 = p0 + (p1 - p0) * b, m1 = q0 + (q1 - q0) * b;
  if (grad) { G[2] = m1 - m0; G[1] = (p1 - p0) * (1 - e) + (q1 - q0) * e; G[0] = ((v1 - v0) * (1 - b) + (v3_ - v2) * b) * (1 - e) + ((w1 - w0) * (1 - b) + (w3 - w2) * b) * e; const l = Math.hypot(G[0], G[1], G[2]) || 1; G[0] /= l; G[1] /= l; G[2] /= l; }
  return m0 + (m1 - m0) * e;
}
