/**
 * THE LAST CENTIMETRES. Two bodies that lean on each other press flat where they touch. What the solver (flesh.ts) leaves is taken by the skin itself, the very skin
 * that is drawn: wherever a point of one man's skin is inside the other man's, both skins give, the softer one more, until they lie on each other. A forearm sinks
 * into a belly, a belly does not go through a forearm.
 *
 * Only skin near the other man is worked out, and only while they are near each other. The answer is one small shift for each point (`off`), which the graphics card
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
const ROW = 96, BLOCK = 15.4;
/** One man's skin, as far as it is needed. */
class Skin {
  readonly n: number; readonly web: Web; readonly P: Float32Array; readonly N: Float32Array; readonly w: Float32Array; readonly wn: Float32Array; readonly off: Float32Array; readonly sum: Float32Array; readonly body: Carried; readonly of: Uint8Array; readonly hard: Float32Array; readonly soft: Float32Array; /** points by part */ readonly own: Uint16Array[]; private readonly few: Uint8Array;
  readonly on: Uint8Array; /** points that are posed this time */ readonly live: Uint16Array; count = 0; readonly box = new Float32Array(6); private readonly bi: ArrayLike<number>; private readonly bw: ArrayLike<number>; private readonly d: Float64Array; private readonly head = new Int32Array(HASH); private readonly chain: Int32Array; readonly thick: Float32Array;
  constructor(readonly S: Shown) {
    const rig = S.pose.rig, s = rig.skin!(), solid = rig.solid!, n = s.pos.length / 3; this.n = n; this.web = web(n, s.tri); this.P = Float32Array.from(s.pos); this.bi = s.bi; this.bw = s.bw; this.N = new Float32Array(n * 3); this.w = new Float32Array(n * 3); this.wn = new Float32Array(n * 3); this.off = new Float32Array(n * 4); this.sum = new Float32Array(n * 3); this.hot = new Uint8Array(n); this.thick = s.thick ?? new Float32Array(n); this.body = new Carried(S, solid); this.of = solid.of; this.on = new Uint8Array(solid.parts.length); this.live = new Uint16Array(n); this.chain = new Int32Array(n); this.d = new Float64Array(rig.n * 8);
    const P = this.P, N = this.N, T = s.tri; for (let t = 0; t < T.length; t += 3) { const i = T[t] * 3, j = T[t + 1] * 3, k = T[t + 2] * 3, ax = P[j] - P[i], ay = P[j + 1] - P[i + 1], az = P[j + 2] - P[i + 2], cx = P[k] - P[i], cy = P[k + 1] - P[i + 1], cz = P[k + 2] - P[i + 2], x = ay * cz - az * cy, y = az * cx - ax * cz, z = ax * cy - ay * cx; for (const q of [i, j, k]) { N[q] += x; N[q + 1] += y; N[q + 2] += z; } } for (let v = 0; v < n * 3; v += 3) { const l = Math.hypot(N[v], N[v + 1], N[v + 2]) || 1; N[v] /= l; N[v + 1] /= l; N[v + 2] /= l; }
    const pick = (L: [RegExp, number][], name: string): number => L.find((e) => e[0].test(name))![1], names = solid.parts.map((p) => p.name); this.hard = Float32Array.from(names, (x) => pick(HARD, x)); this.soft = Float32Array.from(names, (x) => pick(SOFT, x)); this.own = names.map((_, i) => Uint16Array.from([...this.of.keys()].filter((v) => this.of[v] === i)));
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
  private point(v: number): void {
    const d = this.d, BI = this.bi, BW = this.bw, b = this.P, m = this.N, o = this.w, f = BI[v * 4] * 8, B = this.box; let r0 = 0, r1 = 0, r2 = 0, r3 = 0, r4 = 0, r5 = 0, r6 = 0, r7 = 0; for (let k = 0; k < 4; k++) { const wt = BW[v * 4 + k]; if (!wt) continue; const g = BI[v * 4 + k] * 8, s = d[g] * d[f] + d[g + 1] * d[f + 1] + d[g + 2] * d[f + 2] + d[g + 3] * d[f + 3] < 0 ? -wt : wt; r0 += d[g] * s; r1 += d[g + 1] * s; r2 += d[g + 2] * s; r3 += d[g + 3] * s; r4 += d[g + 4] * s; r5 += d[g + 5] * s; r6 += d[g + 6] * s; r7 += d[g + 7] * s; }
    const l = 1 / Math.sqrt(r0 * r0 + r1 * r1 + r2 * r2 + r3 * r3), x = r0 * l, y = r1 * l, z = r2 * l, W = r3 * l, dx = r4 * l, dy = r5 * l, dz = r6 * l, dw = r7 * l, q = v * 3; let a = b[q], c = b[q + 1], e = b[q + 2], ux = y * e - z * c + W * a, uy = z * a - x * e + W * c, uz = x * c - y * a + W * e; const X = a + 2 * (y * uz - z * uy) + 2 * (W * dx - dw * x + y * dz - z * dy), Y = c + 2 * (z * ux - x * uz) + 2 * (W * dy - dw * y + z * dx - x * dz), Z = e + 2 * (x * uy - y * ux) + 2 * (W * dz - dw * z + x * dy - y * dx); o[q] = X; o[q + 1] = Y; o[q + 2] = Z;
    a = m[q]; c = m[q + 1]; e = m[q + 2]; ux = y * e - z * c + W * a; uy = z * a - x * e + W * c; uz = x * c - y * a + W * e; const n = this.wn; n[q] = a + 2 * (y * uz - z * uy); n[q + 1] = c + 2 * (z * ux - x * uz); n[q + 2] = e + 2 * (x * uy - y * ux);
    if (X < B[0]) B[0] = X; if (Y < B[1]) B[1] = Y; if (Z < B[2]) B[2] = Z; if (X > B[3]) B[3] = X; if (Y > B[4]) B[4] = Y; if (Z > B[5]) B[5] = Z; this.live[this.count++] = v; if (this.few[v]) { const h = hash(Math.floor(X / CELL), Math.floor(Y / CELL), Math.floor(Z / CELL)); this.chain[v] = this.head[h]; this.head[h] = v; }
  }
  private readonly rows = new Int32Array(ROW * ROW); private readonly link = new Int32Array(60000); private readonly cell3 = new Int32Array(60000); private ready = false;
  /** Is a place inside this skin? A line through it goes in and comes out again. */
  inside(x: number, y: number, z: number): boolean {
    const w = this.w, T = this.web.tri, B = this.box; if (!this.ready) { this.ready = true; this.rows.fill(-1); let n = 0; const c = (v: number): number => Math.max(0, Math.min(ROW - 1, Math.floor(v / 0.025))); for (let t = 0; t < T.length; t += 3) { if (!this.on[this.of[T[t]]] || !this.on[this.of[T[t + 1]]] || !this.on[this.of[T[t + 2]]]) continue; const i = T[t] * 3, j = T[t + 1] * 3, k = T[t + 2] * 3, R = this.part; if (w[i + 1] < R[0] && w[j + 1] < R[0] && w[k + 1] < R[0] || w[i + 1] > R[1] && w[j + 1] > R[1] && w[k + 1] > R[1] || w[i + 2] < R[2] && w[j + 2] < R[2] && w[k + 2] < R[2] || w[i + 2] > R[3] && w[j + 2] > R[3] && w[k + 2] > R[3]) continue; const ya = c(Math.min(w[i + 1], w[j + 1], w[k + 1]) - B[1]), yb = c(Math.max(w[i + 1], w[j + 1], w[k + 1]) - B[1]), za = c(Math.min(w[i + 2], w[j + 2], w[k + 2]) - B[2]), zb = c(Math.max(w[i + 2], w[j + 2], w[k + 2]) - B[2]); for (let q = ya; q <= yb; q++) for (let r = za; r <= zb; r++) { if (n >= this.link.length) break; this.cell3[n] = t; this.link[n] = this.rows[q * ROW + r]; this.rows[q * ROW + r] = n++; } } }
    const cy = Math.floor((y - B[1]) / 0.025), cz = Math.floor((z - B[2]) / 0.025); if (cy < 0 || cz < 0 || cy >= ROW || cz >= ROW) return false; y += 1.3e-6; z += 0.7e-6; let a = 0, b = 0; for (let n = this.rows[cy * ROW + cz]; n >= 0; n = this.link[n]) { const t = this.cell3[n], i = T[t] * 3, j = T[t + 1] * 3, k = T[t + 2] * 3, y1 = w[i + 1] - y, z1 = w[i + 2] - z, y2 = w[j + 1] - y, z2 = w[j + 2] - z, y3 = w[k + 1] - y, z3 = w[k + 2] - z, p = y2 * z3 - y3 * z2, q = y3 * z1 - y1 * z3, r = y1 * z2 - y2 * z1; if (!(p > 0 && q > 0 && r > 0) && !(p < 0 && q < 0 && r < 0)) continue; const s = p + q + r; if ((w[i] * p + w[j] * q + w[k] * r) / s > x) a += s > 0 ? 1 : -1; else b -= s > 0 ? 1 : -1; } return a > 0 && b > 0;
  }
  /** Where there is any skin of his within reach, in blocks of six and a half centimetres. */ private readonly full = new Uint8Array(64 * 64 * 64);
  private map(): void { const B = this.box, w = this.w, F = this.full; F.fill(0); for (let i = 0; i < this.count; i++) { const v = this.live[i]; if (!this.few[v]) continue; const q = v * 3, x = Math.min(61, Math.floor((w[q] - B[0]) * BLOCK) + 1), y = Math.min(61, Math.floor((w[q + 1] - B[1]) * BLOCK) + 1), z = Math.min(61, Math.floor((w[q + 2] - B[2]) * BLOCK) + 1); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const o = ((x + a) * 64 + y + b) * 64 + z; F[o - 1] = F[o] = F[o + 1] = 1; } } }
  reach(x: number, y: number, z: number): boolean { const B = this.box, i = Math.floor((x - B[0]) * BLOCK) + 1, j = Math.floor((y - B[1]) * BLOCK) + 1, k = Math.floor((z - B[2]) * BLOCK) + 1; return i >= 0 && j >= 0 && k >= 0 && i < 64 && j < 64 && k < 64 && this.full[(i * 64 + j) * 64 + k] > 0; }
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
  readonly skin: readonly [Skin, Skin]; /** something is pressed this time */ on = false; private readonly was = [false, false];
  private count = 0; private readonly who = new Uint8Array(MANY); private readonly pt = new Uint16Array(MANY); private readonly tr = new Uint16Array(MANY * 3); private readonly bc = new Float32Array(MANY * 3); private readonly nn = new Float32Array(MANY * 3); private readonly gap = new Float32Array(MANY);
  constructor(a: Shown, b: Shown) { this.skin = [new Skin(a), new Skin(b)]; }
  /** Shifts of either man's points that differ from last time: worth sending. */ changed = false;
  update(): void {
    const [A, B] = this.skin, any = this.near(); this.changed = any || this.on; if (this.on) { A.off.fill(0); B.off.fill(0); } this.on = any; if (!any) return; A.pose(); B.pose(); for (const [s, o] of [[A, B], [B, A]]) { s.part[0] = o.box[1]; s.part[1] = o.box[4]; s.part[2] = o.box[2]; s.part[3] = o.box[5]; } this.count = 0; this.find(0, true); this.find(1, true); if (!this.count) { this.on = false; return; }
    this.press(ROUNDS); this.even(); this.press(2); this.take(); A.face(); B.face(); this.count = 0; this.find(0, false); this.find(1, false); this.press(ROUNDS); this.take(); for (const s of this.skin) for (let i = 0; i < s.count; i++) { const v = s.live[i] * 3, o = (v / 3) * 4; s.off[o] = s.sum[v]; s.off[o + 1] = s.sum[v + 1]; s.off[o + 2] = s.sum[v + 2]; }
  }
  /** What has been found so far is where the skin is now: pressed out of one thing it can be in the next. */
  private take(): void { for (const s of this.skin) for (let i = 0; i < s.count; i++) { const v = s.live[i], o = v * 4, q = v * 3; for (let k = 0; k < 3; k++) { s.w[q + k] += s.off[o + k]; s.sum[q + k] += s.off[o + k]; s.off[o + k] = 0; } const m = s.soft[s.of[v]] * 1.3, l = Math.hypot(s.sum[q], s.sum[q + 1], s.sum[q + 2]); if (l > m) for (let k = 0; k < 3; k++) { const c = s.sum[q + k] * (1 - m / l); s.sum[q + k] -= c; s.w[q + k] -= c; } } }
  /** What is known about one point, for the checks. */ about(m: number, v: number): string { const l: string[] = []; for (let n = 0; n < this.count; n++) if (this.who[n] === m && this.pt[n] === v) l.push(`touch ${this.tr[n * 3]}`); return (l.join(' ') || 'no touch') + (this.skin[m].on[this.skin[m].of[v]] ? '' : ', part off'); }
  /** Which parts could touch. */
  private near(): boolean {
    const [A, B] = this.skin; A.on.fill(0); B.on.fill(0); const p = A.S.pose.P[0], q = B.S.pose.P[0]; if ((p[0] - q[0]) ** 2 + (p[2] - q[2]) ** 2 > 6) return false; A.body.begin(); B.body.begin(); const pa = A.body.solid.parts, pb = B.body.solid.parts; let any = false;
    for (let i = 0; i < pa.length; i++) for (let j = 0; j < pb.length; j++) { const u = A.body.mid[i], v = B.body.mid[j], r = pa[i].r + pb[j].r + 0.03; if ((u[0] - v[0]) ** 2 + (u[1] - v[1]) ** 2 + (u[2] - v[2]) ** 2 < r * r) { A.on[i] = B.on[j] = 1; any = true; } } if (!any) return false;
    // skin across a joint belongs to both sides of it
    for (const s of this.skin) { const L = s.body.solid.parts, add: number[] = []; for (let i = 0; i < L.length; i++) if (!s.on[i]) for (let j = 0; j < L.length; j++) if (s.on[j]) { const u = s.body.mid[i], v = s.body.mid[j], r = L[i].r + 0.03; if ((u[0] - v[0]) ** 2 + (u[1] - v[1]) ** 2 + (u[2] - v[2]) ** 2 < r * r) { add.push(i); break; } } for (const i of add) s.on[i] = 1; } return true;
  }
  /** Points of man m that are inside the other, or about to be: each with the piece of skin it has to stay outside of. */
  private find(m: number, fresh: boolean): void {
    const A = this.skin[m], B = this.skin[1 - m], b = B.box, w = A.w, u = B.w, un = B.wn, { tri, tAt, tris } = B.web; const L = fresh ? A.live : A.close, N = fresh ? A.count : A.closeN; if (fresh) A.closeN = 0; for (let i = 0; i < N; i++) {
      const v = L[i], q = v * 3, x = w[q], y = w[q + 1], z = w[q + 2]; if (x < b[0] - LOOK || y < b[1] - LOOK || z < b[2] - LOOK || x > b[3] + LOOK || y > b[4] + LOOK || z > b[5] + LOOK || fresh && !B.reach(x, y, z)) continue; let c: number; if (fresh) c = B.nearest(x, y, z); else { const g = A.closeTo[i] * 3; c = B.walk(A.closeTo[i], (u[g] - x) ** 2 + (u[g + 1] - y) ** 2 + (u[g + 2] - z) ** 2, x, y, z); if (FOUND > 1.5e-4) c = B.nearest(x, y, z); } if (c < 0 || FOUND > DEEP * DEEP || this.count >= MANY || FOUND > 4e-4 && (x - u[c * 3]) * un[c * 3] + (y - u[c * 3 + 1]) * un[c * 3 + 1] + (z - u[c * 3 + 2]) * un[c * 3 + 2] > 0.3 * Math.sqrt(FOUND)) continue; let me = i; if (fresh) { if (A.closeN >= A.close.length) continue; me = A.closeN++; A.close[me] = v; A.closeTo[me] = c; A.closeIn[me] = 0; }
      // the nearest place on the triangles round that point
      let best = 1e9, T = -1, b0 = 0, b1 = 0, b2 = 0; for (let k = tAt[c]; k < tAt[c + 1]; k++) { const t = tris[k]; if (!B.on[B.of[tri[t]]] || !B.on[B.of[tri[t + 1]]] || !B.on[B.of[tri[t + 2]]]) continue; const e = onTri(u, tri[t] * 3, tri[t + 1] * 3, tri[t + 2] * 3, x, y, z); if (e < best) { best = e; T = t; b0 = BC[0]; b1 = BC[1]; b2 = BC[2]; } } if (T < 0) continue;
      const i0 = tri[T] * 3, i1 = tri[T + 1] * 3, i2 = tri[T + 2] * 3; let nx = un[i0] * b0 + un[i1] * b1 + un[i2] * b2, ny = un[i0 + 1] * b0 + un[i1 + 1] * b1 + un[i2 + 1] * b2, nz = un[i0 + 2] * b0 + un[i1 + 2] * b1 + un[i2 + 2] * b2; const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l; const cx = u[i0] * b0 + u[i1] * b1 + u[i2] * b2, cy = u[i0 + 1] * b0 + u[i1 + 1] * b1 + u[i2 + 1] * b2, cz = u[i0 + 2] * b0 + u[i1 + 2] * b1 + u[i2 + 2] * b2, side = (x - cx) * nx + (y - cy) * ny + (z - cz) * nz, d = Math.sqrt(best);
      if (fresh ? d > 0.004 && B.inside(x, y, z) !== side < 0 : d > 0.012 && side < 0 && !A.closeIn[me]) continue; if (fresh && side < 0) A.closeIn[me] = 1; /* behind a fold of skin the nearest place says nothing */ if (side > 0) { if (d > 0.01) continue; } else if (d > 0.006) { nx = (cx - x) / d; ny = (cy - y) / d; nz = (cz - z) / d; }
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
