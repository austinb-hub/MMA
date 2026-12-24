/**
 * THE LAST CENTIMETRES. Two bodies that lean on each other press flat where they touch. What the solver (flesh.ts) leaves is taken by the skin itself, the very skin
 * that is drawn: wherever a point of one man's skin is inside the other man's, both skins give, the softer one more, until they lie on each other. A forearm sinks
 * into a belly, a belly does not go through a forearm.
 *
 * Only skin near the other man is worked out, and only while they are near each other. The answer is one small shift for each point (`drawn`), which the graphics card
 * adds to what it has posed (gfx/dqs.ts): the picture and the checks (tools/probe/skin.ts) use the same numbers.
 */
import { Carried } from './skins';
import type { Pose } from './solver';

/** Whoever is drawn: his bones as the picture has them. */ export interface Shown { readonly pose: Pose }

/** How hard each part is: the softer of two gives more. */
const HARD: [RegExp, number][] = [[/^head$/, 9], [/^(shin|knee)/, 7], [/^(farm|elbow)/, 6], [/^(tips|near|thumb|hand|foot)/, 5], [/^neck$/, 5], [/^(uarm|shoulder)/, 3], [/^(thigh|hip)/, 2.5], [/^(upper|chest|pelvis)$/, 2], [/^(belly|waist)$/, 1.2]];
/** How far a part's skin can be pressed, metres. */
const SOFT: [RegExp, number][] = [[/^(belly|waist)$/, 0.06], [/^(thigh|hip|chest|pelvis|upper)/, 0.055], [/^(uarm|shoulder|neck)/, 0.045], [/^head$/, 0.012], [/./, 0.04]];
/** Skin ends up this far off the other's, metres. */ const CLEAR = 0.0025; const LOOK = 0.02, DEEP = 0.12, ROUNDS = 6;
/** What everybody's skin has in common, since all are one mesh pulled into shape: who is next to whom, and a thin choice of points to start looking from. */
interface Web { n: number; tri: ArrayLike<number>; at: Uint32Array; next: Uint16Array; tAt: Uint32Array; tris: Uint32Array }
let WEB: Web | null = null; function web(n: number, tri: ArrayLike<number>): Web {
  if (WEB && WEB.n === n) return WEB; const S = Array.from({ length: n }, () => new Set<number>()), tAt = new Uint32Array(n + 1), tris = new Uint32Array(tri.length); for (let i = 0; i < tri.length; i++) tAt[tri[i] + 1]++; for (let i = 0; i < n; i++) tAt[i + 1] += tAt[i]; const put = tAt.slice(); for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const v = tri[t + k]; tris[put[v]++] = t; S[v].add(tri[t + (k + 1) % 3]); S[v].add(tri[t + (k + 2) % 3]); }
  const at = new Uint32Array(n + 1); for (let i = 0; i < n; i++) at[i + 1] = at[i] + S[i].size; const next = new Uint16Array(at[n]); S.forEach((s, i) => { let k = at[i]; for (const v of s) next[k++] = v; }); return (WEB = { n, tri, at, next, tAt, tris });
}
const CELL = 0.04, HASH = 1 << 12, hash = (x: number, y: number, z: number): number => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (HASH - 1);
/** Limbs begin in the trunk. */ const CORE = /^(shoulder|hip)/;
const ROW = 96, GRID = 112, BLOCK = 45;
/** One man's skin, as far as it is needed. */
class Skin {
  readonly n: number; readonly web: Web; readonly P: Float32Array; readonly N: Float32Array; readonly w: Float32Array; readonly wn: Float32Array; readonly off: Float32Array; /** what is drawn of it */ readonly drawn: Float32Array; readonly sum: Float32Array; readonly body: Carried; readonly of: Uint8Array; readonly hard: Float32Array; readonly soft: Float32Array; /** parts that share a triangle */ readonly beside: number[][]; /** triangles, by the part of their first corner */ private readonly mine: Uint32Array[]; /** points by part */ readonly own: Uint16Array[]; private readonly few: Uint8Array;
  readonly on: Uint8Array; /** points that are posed this time */ readonly live: Uint16Array; count = 0; readonly box = new Float32Array(6); private readonly bi: ArrayLike<number>; private readonly bw: ArrayLike<number>; private readonly d: Float64Array; private readonly head = new Int32Array(HASH); private readonly chain: Int32Array; readonly thick: Float32Array;
  constructor(readonly S: Shown) {
    const rig = S.pose.rig, s = rig.skin!(), solid = rig.solid!, n = s.pos.length / 3; this.n = n; this.web = web(n, s.tri); this.P = Float32Array.from(s.pos); this.bi = s.bi; this.bw = s.bw; this.N = new Float32Array(n * 3); this.w = new Float32Array(n * 3); this.wn = new Float32Array(n * 3); this.off = new Float32Array(n * 4); this.sum = new Float32Array(n * 3); this.drawn = new Float32Array(n * 4); this.hot = new Uint8Array(n); this.thick = s.thick ?? new Float32Array(n); this.body = new Carried(S, solid); this.of = solid.of; this.on = new Uint8Array(solid.parts.length); this.live = new Uint16Array(n); this.chain = new Int32Array(n); this.d = new Float64Array(rig.n * 8);
    const P = this.P, N = this.N, T = s.tri; for (let t = 0; t < T.length; t += 3) { const i = T[t] * 3, j = T[t + 1] * 3, k = T[t + 2] * 3, ax = P[j] - P[i], ay = P[j + 1] - P[i + 1], az = P[j + 2] - P[i + 2], cx = P[k] - P[i], cy = P[k + 1] - P[i + 1], cz = P[k + 2] - P[i + 2], x = ay * cz - az * cy, y = az * cx - ax * cz, z = ax * cy - ay * cx; for (const q of [i, j, k]) { N[q] += x; N[q + 1] += y; N[q + 2] += z; } } for (let v = 0; v < n * 3; v += 3) { const l = Math.hypot(N[v], N[v + 1], N[v + 2]) || 1; N[v] /= l; N[v + 1] /= l; N[v + 2] /= l; }
    const pick = (L: [RegExp, number][], name: string): number => L.find((e) => e[0].test(name))![1], names = solid.parts.map((p) => p.name); this.hard = Float32Array.from(names, (x) => pick(HARD, x)); this.soft = Float32Array.from(names, (x) => pick(SOFT, x)); { const S = names.map(() => new Set<number>()); for (let t = 0; t < s.tri.length; t += 3) for (let k = 0; k < 3; k++) S[this.of[s.tri[t + k]]].add(this.of[s.tri[t + (k + 1) % 3]]); this.beside = S.map((x) => [...x]); } this.mine = names.map((_, i) => Uint32Array.from({ length: s.tri.length / 3 }, (_q, t) => t * 3).filter((t) => this.of[s.tri[t]] === i)); this.own = names.map((_, i) => Uint16Array.from([...this.of.keys()].filter((v) => this.of[v] === i)));
    // one point in two centimetres is enough to start from
    this.few = new Uint8Array(n); const seen = new Set<string>(); for (let v = 0; v < n; v++) { const k = `${this.of[v]},${Math.floor(P[v * 3] / 0.02)},${Math.floor(P[v * 3 + 1] / 0.02)},${Math.floor(P[v * 3 + 2] / 0.02)}`; if (!seen.has(k)) { seen.add(k); this.few[v] = 1; } }
  }
  /** Poses the skin of the parts that are `on`. */
  pose(): void {
    const S = this.S, R = S.pose.rig.rest, w = S.pose.w, t = S.pose.p, d = this.d, B = this.box; B.set([9, 9, 9, -9, -9, -9]); for (let i = 0, n = S.pose.rig.n; i < n; i++) { const a = i * 4, c = i * 3, qx = w[a], qy = w[a + 1], qz = w[a + 2], qw = w[a + 3], x = R[c], y = R[c + 1], z = R[c + 2], ax = 2 * (qy * z - qz * y), ay = 2 * (qz * x - qx * z), az = 2 * (qx * y - qy * x), tx = t[c] - (x + qw * ax + qy * az - qz * ay), ty = t[c + 1] - (y + qw * ay + qz * ax - qx * az), tz = t[c + 2] - (z + qw * az + qx * ay - qy * ax), k = i * 8; d[k] = qx; d[k + 1] = qy; d[k + 2] = qz; d[k + 3] = qw; d[k + 4] = 0.5 * (tx * qw + ty * qz - tz * qy); d[k + 5] = 0.5 * (-tx * qz + ty * qw + tz * qx); d[k + 6] = 0.5 * (tx * qy - ty * qx + tz * qw); d[k + 7] = -0.5 * (tx * qx + ty * qy + tz * qz); }
    this.count = 0; this.ready = false; this.sum.fill(0); this.head.fill(-1); for (let p = 0; p < this.own.length; p++) if (this.on[p]) for (const v of this.own[p]) this.point(v); this.map();
  }
  /** Which way pressed skin faces. */
  face(): void {
    const T = this.web.tri, w = this.w, N = this.wn, o = this.sum, hot = this.hot; hot.fill(0); for (let i = 0; i < this.count; i++) { const v = this.live[i], q = v * 3; if (o[q] || o[q + 1] || o[q + 2]) { hot[v] = 1; N[q] = N[q + 1] = N[q + 2] = 0; } }
    for (let t = 0; t < T.length; t += 3) { const a = T[t], b = T[t + 1], c = T[t + 2]; if (!hot[a] && !hot[b] && !hot[c]) continue; const i = a * 3, j = b * 3, k = c * 3, ax = w[j] - w[i], ay = w[j + 1] - w[i + 1], az = w[j + 2] - w[i + 2], cx = w[k] - w[i], cy = w[k + 1] - w[i + 1], cz = w[k + 2] - w[i + 2], x = ay * cz - az * cy, y = az * cx - ax * cz, z = ax * cy - ay * cx; if (hot[a]) { N[i] += x; N[i + 1] += y; N[i + 2] += z; } if (hot[b]) { N[j] += x; N[j + 1] += y; N[j + 2] += z; } if (hot[c]) { N[k] += x; N[k + 1] += y; N[k + 2] += z; } }
    for (let i = 0; i < this.count; i++) { const v = this.live[i], q = v * 3; if (!hot[v]) continue; const l = 1 / (Math.sqrt(N[q] * N[q] + N[q + 1] * N[q + 1] + N[q + 2] * N[q + 2]) || 1); N[q] *= l; N[q + 1] *= l; N[q + 2] *= l; }
  }
  private readonly hot: Uint8Array;
  /** Bones blended in straight lines, like the skin that is drawn (`lbPt` in gfx/dqs.ts). */
  private point(v: number): void {
    const d = this.d, BI = this.bi, BW = this.bw, b = this.P, m = this.N, o = this.w, n = this.wn, B = this.box, q = v * 3, a = b[q], c = b[q + 1], e = b[q + 2], f = m[q], g = m[q + 1], h = m[q + 2]; let X = 0, Y = 0, Z = 0, U = 0, V = 0, W = 0;
    for (let k = 0; k < 4; k++) {
      const wt = BW[v * 4 + k] / 255; if (!wt) continue; const i = BI[v * 4 + k] * 8, x = d[i], y = d[i + 1], z = d[i + 2], w = d[i + 3], dx = d[i + 4], dy = d[i + 5], dz = d[i + 6], dw = d[i + 7]; let ux = y * e - z * c + w * a, uy = z * a - x * e + w * c, uz = x * c - y * a + w * e;
      X += wt * (a + 2 * (y * uz - z * uy) + 2 * (w * dx - dw * x + y * dz - z * dy)); Y += wt * (c + 2 * (z * ux - x * uz) + 2 * (w * dy - dw * y + z * dx - x * dz)); Z += wt * (e + 2 * (x * uy - y * ux) + 2 * (w * dz - dw * z + x * dy - y * dx));
      ux = y * h - z * g + w * f; uy = z * f - x * h + w * g; uz = x * g - y * f + w * h; U += wt * (f + 2 * (y * uz - z * uy)); V += wt * (g + 2 * (z * ux - x * uz)); W += wt * (h + 2 * (x * uy - y * ux));
    } o[q] = X; o[q + 1] = Y; o[q + 2] = Z; const l = 1 / (Math.sqrt(U * U + V * V + W * W) || 1); n[q] = U * l; n[q + 1] = V * l; n[q + 2] = W * l;
    if (X < B[0]) B[0] = X; if (Y < B[1]) B[1] = Y; if (Z < B[2]) B[2] = Z; if (X > B[3]) B[3] = X; if (Y > B[4]) B[4] = Y; if (Z > B[5]) B[5] = Z; this.live[this.count++] = v; if (this.few[v]) { const h = hash(Math.floor(X / CELL), Math.floor(Y / CELL), Math.floor(Z / CELL)); this.chain[v] = this.head[h]; this.head[h] = v; }
  }
  private readonly rows = new Int32Array(ROW * ROW); private readonly link = new Int32Array(160000); private readonly cell3 = new Int32Array(160000); private ready = false;
  /** Is a place inside this skin? A line through it goes in and comes out again. */
  inside(x: number, y: number, z: number): boolean {
    const w = this.w, T = this.web.tri, B = this.box; if (!this.ready) { this.ready = true; this.rows.fill(-1); let n = 0; const c = (v: number): number => Math.max(0, Math.min(ROW - 1, Math.floor(v / 0.025))); for (let p = 0; p < this.mine.length; p++) if (this.on[p]) for (const t of this.mine[p]) { if (!this.on[this.of[T[t + 1]]] || !this.on[this.of[T[t + 2]]]) continue; const i = T[t] * 3, j = T[t + 1] * 3, k = T[t + 2] * 3, R = this.part; if (w[i + 1] < R[0] && w[j + 1] < R[0] && w[k + 1] < R[0] || w[i + 1] > R[1] && w[j + 1] > R[1] && w[k + 1] > R[1] || w[i + 2] < R[2] && w[j + 2] < R[2] && w[k + 2] < R[2] || w[i + 2] > R[3] && w[j + 2] > R[3] && w[k + 2] > R[3]) continue; const ya = c(Math.min(w[i + 1], w[j + 1], w[k + 1]) - B[1]), yb = c(Math.max(w[i + 1], w[j + 1], w[k + 1]) - B[1]), za = c(Math.min(w[i + 2], w[j + 2], w[k + 2]) - B[2]), zb = c(Math.max(w[i + 2], w[j + 2], w[k + 2]) - B[2]); for (let q = ya; q <= yb; q++) for (let r = za; r <= zb; r++) { if (n >= this.link.length) break; this.cell3[n] = t; this.link[n] = this.rows[q * ROW + r]; this.rows[q * ROW + r] = n++; } } }
    const cy = Math.floor((y - B[1]) / 0.025), cz = Math.floor((z - B[2]) / 0.025); if (cy < 0 || cz < 0 || cy >= ROW || cz >= ROW) return false; y += 1.3e-6; z += 0.7e-6; let a = 0, b = 0; for (let n = this.rows[cy * ROW + cz]; n >= 0; n = this.link[n]) { const t = this.cell3[n], i = T[t] * 3, j = T[t + 1] * 3, k = T[t + 2] * 3, y1 = w[i + 1] - y, z1 = w[i + 2] - z, y2 = w[j + 1] - y, z2 = w[j + 2] - z, y3 = w[k + 1] - y, z3 = w[k + 2] - z, p = y2 * z3 - y3 * z2, q = y3 * z1 - y1 * z3, r = y1 * z2 - y2 * z1; if (!(p > 0 && q > 0 && r > 0) && !(p < 0 && q < 0 && r < 0)) continue; const s = p + q + r; if ((w[i] * p + w[j] * q + w[k] * r) / s > x) a += s > 0 ? 1 : -1; else b -= s > 0 ? 1 : -1; } return a + b > 0; /* twice, or once where an arm that is not needed is missing on the way */
  }
  /** Blocks of two centimetres: 1 there is skin of his in or beside it, 2 none, but on both sides of it, 3 nothing of him, 5 all of it in him, 0 nobody has asked yet. */ private readonly full = new Uint8Array(GRID * GRID * GRID);
  private map(): void { const B = this.box, w = this.w, F = this.full; F.fill(0); for (let i = 0; i < this.count; i++) { const v = this.live[i], q = v * 3, x = Math.min(GRID - 3, Math.floor((w[q] - B[0]) * BLOCK) + 1), y = Math.min(GRID - 3, Math.floor((w[q + 1] - B[1]) * BLOCK) + 1), z = Math.min(GRID - 3, Math.floor((w[q + 2] - B[2]) * BLOCK) + 1), c = (z * GRID + y) * GRID + x; if (F[c] === 4) continue; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const o = c + (a * GRID + b) * GRID; if (F[o - 1] !== 4) F[o - 1] = 1; if (F[o] !== 4) F[o] = 1; if (F[o + 1] !== 4) F[o + 1] = 1; } F[c] = 4; } }
  /** Can this place be in his skin, or just off it? */
  reach(x: number, y: number, z: number): boolean {
    const B = this.box, F = this.full, i = Math.floor((x - B[0]) * BLOCK) + 1, j = Math.floor((y - B[1]) * BLOCK) + 1, k = Math.floor((z - B[2]) * BLOCK) + 1; if (i < 0 || j < 0 || k < 0 || i >= GRID || j >= GRID || k >= GRID) return false; const row = (k * GRID + j) * GRID, f = F[row + i]; if (f === 1 || f > 3) return true;
    if (f === 0) { let a = i, b = i; while (a >= 0 && F[row + a] !== 1 && F[row + a] !== 4) a--; while (b < GRID && F[row + b] !== 1 && F[row + b] !== 4) b++; const is = a >= 0 && b < GRID ? 2 : 3; for (let n = a + 1; n < b; n++) F[row + n] = is; if (is === 3) return false; } else if (f === 3) return false; const is = this.inside(x, y, z); F[row + i] = is ? 5 : 3; return is; // no skin near: the whole block is in him, or none of it
  }
  /** Points that are worth another look. */ readonly close = new Uint16Array(20000); /** the nearest point of the other's skin the first time */ readonly closeTo = new Uint16Array(20000); readonly closeIn = new Uint8Array(20000); closeN = 0; /** what of him, up and across, the other can be in at all */ readonly part = new Float32Array(4);
  /** The point of the skin nearest to a place, or -1. Looks among the few, then walks over the skin. */
  nearest(x: number, y: number, z: number): number {
    const w = this.w, cx = Math.floor(x / CELL), cy = Math.floor(y / CELL), cz = Math.floor(z / CELL); let best = 1e9, at = -1, sec = 1e9, at2 = -1; for (let R = 1; R < 4 && (R === 1 || at < 0 || best > 0.0016 * (R - 1) * (R - 1)) && (R !== 2 || this.inside(x, y, z)); R++) for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k += R > 1 && i > -R && i < R && j > -R && j < R ? 2 * R : 1) /* further only for a place that is really in him */ for (let v = this.head[hash(cx + i, cy + j, cz + k)]; v >= 0; v = this.chain[v]) { const q = v * 3, e = (w[q] - x) ** 2 + (w[q + 1] - y) ** 2 + (w[q + 2] - z) ** 2; if (e < best) { if (this.of[v] !== this.of[at]) { sec = best; at2 = at; } best = e; at = v; } else if (e < sec && this.of[v] !== this.of[at]) { sec = e; at2 = v; } }
    if (at < 0) return -1; const a = this.walk(at, best, x, y, z), da = FOUND; if (at2 < 0 || sec > best * 2.5 + 4e-4) return a; const b = this.walk(at2, sec, x, y, z); return FOUND < da ? b : ((FOUND = da), a);
  }
  walk(v: number, best: number, x: number, y: number, z: number): number { const w = this.w, { at, next } = this.web; for (let n = 0; n < 24; n++) { let to = -1; for (let k = at[v]; k < at[v + 1]; k++) { const u = next[k]; if (!this.on[this.of[u]]) continue; const q = u * 3, e = (w[q] - x) ** 2 + (w[q + 1] - y) ** 2 + (w[q + 2] - z) ** 2; if (e < best) { best = e; to = u; } } if (to < 0) break; v = to; } FOUND = best; return v; }
}
let FOUND = 0;
const BC = new Float64Array(3);
/** Most touches at once; there are seldom more than two thousand. */ const MANY = 9000;
export class Dents {
  readonly skin: readonly [Skin, Skin]; /** somebody's skin is pressed in, or on its way back */ on = false; private busy = false;
  private count = 0; private readonly who = new Uint8Array(MANY); private readonly pt = new Uint16Array(MANY); private readonly tr = new Uint16Array(MANY * 3); private readonly bc = new Float32Array(MANY * 3); private readonly nn = new Float32Array(MANY * 3); private readonly gap = new Float32Array(MANY);
  constructor(a: Shown, b: Shown) { this.skin = [new Skin(a), new Skin(b)]; }
  /** Flesh is pressed in quickly and comes back slowly: nothing on it twitches from one picture to the next. `dt`: seconds since the last one. */
  update(dt = 1 / 60): void {
    this.work(); if (!this.busy && !this.on) return; let any = false; const go = dt > 0.1 ? 1 : 0.045 * 60 * dt, back = dt > 0.1 ? 1 : 0.01 * 60 * dt; for (const s of this.skin) { const o = s.off, d = s.drawn; for (let v = 0; v < o.length; v += 4) { const x = o[v] - d[v], y = o[v + 1] - d[v + 1], z = o[v + 2] - d[v + 2]; if (x === 0 && y === 0 && z === 0) { if (d[v] !== 0) any = true; continue; } const l = Math.sqrt(x * x + y * y + z * z), m = o[v] * d[v] + o[v + 1] * d[v + 1] + o[v + 2] * d[v + 2] >= 0 && o[v] ** 2 + o[v + 1] ** 2 + o[v + 2] ** 2 > d[v] ** 2 + d[v + 1] ** 2 + d[v + 2] ** 2 ? go : back, k = l > m ? m / l : 1; d[v] += x * k; d[v + 1] += y * k; d[v + 2] += z * k; if (k === 1) { d[v] = o[v]; d[v + 1] = o[v + 1]; d[v + 2] = o[v + 2]; } any = true; } } this.on = any;
  }
  private work(): void {
    const [A, B] = this.skin, any = this.near(); this.on ||= this.busy; if (this.busy) { A.off.fill(0); B.off.fill(0); } this.busy = any; if (!any) return; A.pose(); B.pose(); for (const [s, o] of [[A, B], [B, A]]) { s.part[0] = o.box[1]; s.part[1] = o.box[4]; s.part[2] = o.box[2]; s.part[3] = o.box[5]; } this.count = 0; this.find(0, true); this.find(1, true); if (!this.count) return;
    this.press(ROUNDS); this.even(); this.press(2); this.take(); A.face(); B.face(); this.count = 0; this.find(0, false); this.find(1, false); this.press(ROUNDS); this.take(); for (const s of this.skin) for (let i = 0; i < s.count; i++) { const v = s.live[i] * 3, o = (v / 3) * 4; s.off[o] = s.sum[v]; s.off[o + 1] = s.sum[v + 1]; s.off[o + 2] = s.sum[v + 2]; }
  }
  /** What has been found so far is where the skin is now: pressed out of one thing it can be in the next. */
  private take(): void { for (const s of this.skin) for (let i = 0; i < s.count; i++) { const v = s.live[i], o = v * 4, q = v * 3; if (!s.off[o] && !s.off[o + 1] && !s.off[o + 2]) continue; for (let k = 0; k < 3; k++) { s.w[q + k] += s.off[o + k]; s.sum[q + k] += s.off[o + k]; s.off[o + k] = 0; } const m = s.soft[s.of[v]] * 1.3, l = Math.hypot(s.sum[q], s.sum[q + 1], s.sum[q + 2]); if (l > m) for (let k = 0; k < 3; k++) { const c = s.sum[q + k] * (1 - m / l); s.sum[q + k] -= c; s.w[q + k] -= c; } } }
  /** What is known about one point, for the checks. */ about(m: number, v: number): string { const l: string[] = []; for (let n = 0; n < this.count; n++) if (this.who[n] === m && this.pt[n] === v) l.push(`touch ${this.tr[n * 3]}`); return (l.join(' ') || 'no touch') + (this.skin[m].on[this.skin[m].of[v]] ? '' : ', part off'); }
  /** Which parts could touch. */
  private near(): boolean {
    const [A, B] = this.skin; A.on.fill(0); B.on.fill(0); const p = A.S.pose.P[0], q = B.S.pose.P[0]; if ((p[0] - q[0]) ** 2 + (p[2] - q[2]) ** 2 > 6) return false; A.body.begin(); B.body.begin(); const pa = A.body.solid.parts, pb = B.body.solid.parts; let any = false;
    for (let i = 0; i < pa.length; i++) for (let j = 0; j < pb.length; j++) { const u = A.body.mid[i], v = B.body.mid[j], r = pa[i].r + pb[j].r + 0.03; if ((u[0] - v[0]) ** 2 + (u[1] - v[1]) ** 2 + (u[2] - v[2]) ** 2 < r * r) { A.on[i] = B.on[j] = 1; any = true; } } if (!any) return false;
    // whether a place is inside can only be said of a skin without holes: a trunk is wanted whole, and every part with those that it goes over into
    for (const s of this.skin) { const L = s.body.solid.parts, on = s.on; if (L.some((p, i) => on[i] && (p.limb === 4 || CORE.test(p.name)))) L.forEach((p, i) => { if (p.limb === 4 || CORE.test(p.name)) on[i] = 1; }); const now = on.slice(); for (let i = 0; i < L.length; i++) if (now[i]) for (const k of s.beside[i]) on[k] = 1; } return true;
  }
  /** Points of man m that are inside the other, or about to be: each with the piece of skin it has to stay outside of. */
  private find(m: number, fresh: boolean): void {
    const A = this.skin[m], B = this.skin[1 - m], b = B.box, w = A.w, u = B.w, un = B.wn, { tri, tAt, tris } = B.web; const L = fresh ? A.live : A.close, N = fresh ? A.count : A.closeN; if (fresh) A.closeN = 0; for (let i = 0; i < N; i++) {
      const v = L[i], q = v * 3, x = w[q], y = w[q + 1], z = w[q + 2]; if (x < b[0] - LOOK || y < b[1] - LOOK || z < b[2] - LOOK || x > b[3] + LOOK || y > b[4] + LOOK || z > b[5] + LOOK || fresh && !B.reach(x, y, z)) continue; let c: number; if (fresh) c = B.nearest(x, y, z); else { const g = A.closeTo[i] * 3; c = B.walk(A.closeTo[i], (u[g] - x) ** 2 + (u[g + 1] - y) ** 2 + (u[g + 2] - z) ** 2, x, y, z); if (FOUND > 1.5e-4) c = B.nearest(x, y, z); } if (c < 0 || FOUND > DEEP * DEEP || this.count >= MANY || FOUND > 4e-4 && (x - u[c * 3]) * un[c * 3] + (y - u[c * 3 + 1]) * un[c * 3 + 1] + (z - u[c * 3 + 2]) * un[c * 3 + 2] > 0.3 * Math.sqrt(FOUND)) continue; let me = i; if (fresh) { if (A.closeN >= A.close.length) continue; me = A.closeN++; A.close[me] = v; A.closeTo[me] = c; A.closeIn[me] = 0; }
      // the nearest place on the triangles round that point
      let best = 1e9, T = -1, b0 = 0, b1 = 0, b2 = 0; for (let k = tAt[c]; k < tAt[c + 1]; k++) { const t = tris[k]; if (!B.on[B.of[tri[t]]] || !B.on[B.of[tri[t + 1]]] || !B.on[B.of[tri[t + 2]]]) continue; const e = onTri(u, tri[t] * 3, tri[t + 1] * 3, tri[t + 2] * 3, x, y, z); if (e < best) { best = e; T = t; b0 = BC[0]; b1 = BC[1]; b2 = BC[2]; } } if (T < 0) continue;
      const i0 = tri[T] * 3, i1 = tri[T + 1] * 3, i2 = tri[T + 2] * 3; let nx = un[i0] * b0 + un[i1] * b1 + un[i2] * b2, ny = un[i0 + 1] * b0 + un[i1 + 1] * b1 + un[i2 + 1] * b2, nz = un[i0 + 2] * b0 + un[i1 + 2] * b1 + un[i2 + 2] * b2; const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l; const cx = u[i0] * b0 + u[i1] * b1 + u[i2] * b2, cy = u[i0 + 1] * b0 + u[i1 + 1] * b1 + u[i2 + 1] * b2, cz = u[i0 + 2] * b0 + u[i1 + 2] * b1 + u[i2 + 2] * b2, side = (x - cx) * nx + (y - cy) * ny + (z - cz) * nz, d = Math.sqrt(best);
      if (side > 0 && d > 0.01) continue; if (fresh ? d > 0.004 && side < 0 && !B.inside(x, y, z) : d > 0.012 && side < 0 && !A.closeIn[me]) continue; if (fresh && side < 0) A.closeIn[me] = 1; /* behind a fold of skin the nearest place says nothing */ if (side > 0) { if (d > 0.01) continue; } else if (d > 0.006) { nx = (cx - x) / d; ny = (cy - y) / d; nz = (cz - z) / d; }
      const n = this.count++; this.who[n] = m; this.pt[n] = v; this.tr[n * 3] = tri[T]; this.tr[n * 3 + 1] = tri[T + 1]; this.tr[n * 3 + 2] = tri[T + 2]; this.bc[n * 3] = b0; this.bc[n * 3 + 1] = b1; this.bc[n * 3 + 2] = b2; this.nn[n * 3] = nx; this.nn[n * 3 + 1] = ny; this.nn[n * 3 + 2] = nz; this.gap[n] = CLEAR + A.thick[v] + Math.max(B.thick[tri[T]], B.thick[tri[T + 1]], B.thick[tri[T + 2]]);
    }
  }
  /** Out of each other, both by their softness. */
  private press(rounds: number): void {
    const { pt, tr, bc, nn, gap, who, count } = this; for (let it = 0; it < rounds; it++) for (let n = 0; n < count; n++) {
      const A = this.skin[who[n]], B = this.skin[1 - who[n]], v = pt[n], i = tr[n * 3], j = tr[n * 3 + 1], k = tr[n * 3 + 2], b0 = bc[n * 3], b1 = bc[n * 3 + 1], b2 = bc[n * 3 + 2], nx = nn[n * 3], ny = nn[n * 3 + 1], nz = nn[n * 3 + 2], a = A.off, b = B.off, w = A.w, u = B.w;
      const d = (w[v * 3] + a[v * 4] - (u[i * 3] + b[i * 4]) * b0 - (u[j * 3] + b[j * 4]) * b1 - (u[k * 3] + b[k * 4]) * b2) * nx + (w[v * 3 + 1] + a[v * 4 + 1] - (u[i * 3 + 1] + b[i * 4 + 1]) * b0 - (u[j * 3 + 1] + b[j * 4 + 1]) * b1 - (u[k * 3 + 1] + b[k * 4 + 1]) * b2) * ny + (w[v * 3 + 2] + a[v * 4 + 2] - (u[i * 3 + 2] + b[i * 4 + 2]) * b0 - (u[j * 3 + 2] + b[j * 4 + 2]) * b1 - (u[k * 3 + 2] + b[k * 4 + 2]) * b2) * nz - gap[n]; if (d >= 0) continue;
      const pa = A.of[v], pb = B.of[b0 > b1 ? (b0 > b2 ? i : k) : b1 > b2 ? j : k], ha = A.hard[pa] ** 2, hb = B.hard[pb] ** 2; let sa = hb / (ha + hb); const la = Math.hypot(a[v * 4], a[v * 4 + 1], a[v * 4 + 2]), lb = Math.hypot(b[i * 4], b[i * 4 + 1], b[i * 4 + 2]); if (la > A.soft[pa]) sa *= 0.3; if (lb > B.soft[pb]) sa = 1 - (1 - sa) * 0.3; const g = -d * sa, h = (d * (1 - sa)) / (b0 * b0 + b1 * b1 + b2 * b2);
      a[v * 4] += nx * g; a[v * 4 + 1] += ny * g; a[v * 4 + 2] += nz * g; b[i * 4] += nx * h * b0; b[i * 4 + 1] += ny * h * b0; b[i * 4 + 2] += nz * h * b0; b[j * 4] += nx * h * b1; b[j * 4 + 1] += ny * h * b1; b[j * 4 + 2] += nz * h * b1; b[k * 4] += nx * h * b2; b[k * 4 + 1] += ny * h * b2; b[k * 4 + 2] += nz * h * b2;
    }
  }
  private readonly tmp = [new Float32Array(0), new Float32Array(0)];
  /** A dent has a rim: the skin beside it comes along. */
  private even(): void {
    for (let m = 0; m < 2; m++) { const s = this.skin[m], o = s.off, { at, next } = s.web; let t = this.tmp[m]; if (!t.length) t = this.tmp[m] = new Float32Array(o.length); for (let i = 0; i < s.count; i++) { const v = s.live[i], a = at[v], e = at[v + 1]; let x = 0, y = 0, z = 0; for (let k = a; k < e; k++) { const u = next[k] * 4; x += o[u]; y += o[u + 1]; z += o[u + 2]; } const c = 0.5 / (e - a); t[v * 4] = o[v * 4] * 0.5 + x * c; t[v * 4 + 1] = o[v * 4 + 1] * 0.5 + y * c; t[v * 4 + 2] = o[v * 4 + 2] * 0.5 + z * c; } for (let i = 0; i < s.count; i++) { const v = s.live[i] * 4; o[v] = t[v]; o[v + 1] = t[v + 1]; o[v + 2] = t[v + 2]; } }
  }
}
/** Distance squared from a place to a triangle; how much each corner has of the nearest point in BC. */
function onTri(w: Float32Array, a: number, b: number, c: number, x: number, y: number, z: number): number {
  const abx = w[b] - w[a], aby = w[b + 1] - w[a + 1], abz = w[b + 2] - w[a + 2], acx = w[c] - w[a], acy = w[c + 1] - w[a + 1], acz = w[c + 2] - w[a + 2], apx = x - w[a], apy = y - w[a + 1], apz = z - w[a + 2], d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz; let v = 0, u = 0;
  if (d1 <= 0 && d2 <= 0) { /* corner a */ } else { const bpx = x - w[b], bpy = y - w[b + 1], bpz = z - w[b + 2], d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz; if (d3 >= 0 && d4 <= d3) v = 1; else { const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3); else { const cpx = x - w[c], cpy = y - w[c + 1], cpz = z - w[c + 2], d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz; if (d6 >= 0 && d5 <= d6) u = 1; else { const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) u = d2 / (d2 - d6); else { const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { u = (d4 - d3) / (d4 - d3 + (d5 - d6)); v = 1 - u; } else { const k = 1 / (va + vb + vc); v = vb * k; u = vc * k; } } } } } }
  BC[0] = 1 - v - u; BC[1] = v; BC[2] = u; const ex = apx - abx * v - acx * u, ey = apy - aby * v - acy * u, ez = apz - abz * v - acz * u; return ex * ex + ey * ey + ez * ez;
}
