/** The drawn skin of a fighter outside the graphics card: the same points, weights and dual quaternions as the shader, for checks that must not trust capsules. */
import { readFileSync } from 'node:fs';
import { ASSETS, loadRaw, nodeShape, nodeSkin } from '../../src/render/body/loadNode';
import type { Pose } from '../../src/render/anim/solver';
import { ROSTER } from '../../src/data/roster';
const S = nodeSkin(), RAW = loadRaw(), NP = RAW.positions, TRI = new Uint32Array(RAW.tris * 3), BI = new Uint8Array(NP * 4), BW = new Uint8Array(NP * 4);
for (let i = 0; i < TRI.length; i++) TRI[i] = S.of[S.index[i]]; for (let v = 0; v < RAW.verts; v++) for (let k = 0; k < 4; k++) { BI[S.of[v] * 4 + k] = S.bi[v * 4 + k]; BW[S.of[v] * 4 + k] = S.bw[v * 4 + k]; }
/** The bone that carries each point most. */ export const HOME = Uint8Array.from({ length: NP }, (_, p) => { let b = 0; for (let k = 1; k < 4; k++) if (BW[p * 4 + k] > BW[p * 4 + b]) b = k; return BI[p * 4 + b]; });
export const bind = (roster: number): Float32Array => { const f = ROSTER[roster]; if (f.code) return Float32Array.from((nodeShape(f.code) as unknown as { pos: Float32Array }).pos); const b = readFileSync(`${ASSETS}bodies/${f.id}.bin`), q = new Uint16Array(b.buffer.slice(b.byteOffset, b.byteOffset + NP * 6)), r = RAW.bodies[f.id], o = new Float32Array(NP * 3); for (let i = 0; i < NP * 3; i++) o[i] = r.lo[i % 3] + (q[i] / 65535) * (r.hi[i % 3] - r.lo[i % 3]); return o; };
const DQ = new Float64Array(65 * 8);
/** Bind points to the world. */
export function skin(p: Pose, b: Float32Array, o: Float64Array): void {
  const R = p.rig.rest, w = p.w, t = p.p, d = DQ; for (let i = 0, n = p.rig.n; i < n; i++) { const a = i * 4, c = i * 3, qx = w[a], qy = w[a + 1], qz = w[a + 2], qw = w[a + 3], x = R[c], y = R[c + 1], z = R[c + 2], ax = 2 * (qy * z - qz * y), ay = 2 * (qz * x - qx * z), az = 2 * (qx * y - qy * x), tx = t[c] - (x + qw * ax + qy * az - qz * ay), ty = t[c + 1] - (y + qw * ay + qz * ax - qx * az), tz = t[c + 2] - (z + qw * az + qx * ay - qy * ax), k = i * 8; d[k] = qx; d[k + 1] = qy; d[k + 2] = qz; d[k + 3] = qw; d[k + 4] = 0.5 * (tx * qw + ty * qz - tz * qy); d[k + 5] = 0.5 * (-tx * qz + ty * qw + tz * qx); d[k + 6] = 0.5 * (tx * qy - ty * qx + tz * qw); d[k + 7] = -0.5 * (tx * qx + ty * qy + tz * qz); }
  const r = new Float64Array(8); for (let v = 0; v < NP; v++) {
    r.fill(0); const f = BI[v * 4] * 8; for (let k = 0; k < 4; k++) { const wt = BW[v * 4 + k]; if (!wt) continue; const g = BI[v * 4 + k] * 8, s = d[g] * d[f] + d[g + 1] * d[f + 1] + d[g + 2] * d[f + 2] + d[g + 3] * d[f + 3] < 0 ? -wt : wt; for (let q = 0; q < 8; q++) r[q] += d[g + q] * s; }
    const l = 1 / Math.hypot(r[0], r[1], r[2], r[3]), x = r[0] * l, y = r[1] * l, z = r[2] * l, W = r[3] * l, dx = r[4] * l, dy = r[5] * l, dz = r[6] * l, dw = r[7] * l, a = b[v * 3], c = b[v * 3 + 1], e = b[v * 3 + 2];
    const ux = y * e - z * c + W * a, uy = z * a - x * e + W * c, uz = x * c - y * a + W * e; o[v * 3] = a + 2 * (y * uz - z * uy) + 2 * (W * dx - dw * x + y * dz - z * dy); o[v * 3 + 1] = c + 2 * (z * ux - x * uz) + 2 * (W * dy - dw * y + z * dx - x * dz); o[v * 3 + 2] = e + 2 * (x * uy - y * ux) + 2 * (W * dz - dw * z + x * dy - y * dx);
  }
}
export { NP, TRI, BI, BW };
/** Which points of one closed skin are inside the other, and how deep: a ray along x counts the walls, the nearest point of the other skin says how far in. */
export class Inside {
  /** Which way the skin faces at each point (length means nothing). */ readonly n = new Float64Array(NP * 3);
  private readonly head = new Int32Array(128 * 128); private next = new Int32Array(4e5); private tri = new Int32Array(4e5); private readonly vh = new Int32Array(1 << 16); private readonly vn = new Int32Array(NP); private b!: Float64Array; private y0 = 0; private z0 = 0;
  build(b: Float64Array): void {
    this.b = b; let y0 = 1e9, z0 = 1e9; for (let i = 0; i < NP; i++) { if (b[i * 3 + 1] < y0) y0 = b[i * 3 + 1]; if (b[i * 3 + 2] < z0) z0 = b[i * 3 + 2]; } this.y0 = y0; this.z0 = z0; this.head.fill(-1); this.vh.fill(-1); let n = 0; const c = (v: number): number => Math.max(0, Math.min(127, Math.floor(v / 0.02)));
    for (let t = 0; t < TRI.length; t += 3) { const i = TRI[t] * 3, j = TRI[t + 1] * 3, k = TRI[t + 2] * 3, ya = c(Math.min(b[i + 1], b[j + 1], b[k + 1]) - y0), yb = c(Math.max(b[i + 1], b[j + 1], b[k + 1]) - y0), za = c(Math.min(b[i + 2], b[j + 2], b[k + 2]) - z0), zb = c(Math.max(b[i + 2], b[j + 2], b[k + 2]) - z0); for (let y = ya; y <= yb; y++) for (let z = za; z <= zb; z++) { if (n >= this.tri.length) return; this.tri[n] = t; this.next[n] = this.head[y * 128 + z]; this.head[y * 128 + z] = n++; } }
    const N = this.n; N.fill(0); for (let t = 0; t < TRI.length; t += 3) { const i = TRI[t] * 3, j = TRI[t + 1] * 3, k = TRI[t + 2] * 3, ax = b[j] - b[i], ay = b[j + 1] - b[i + 1], az = b[j + 2] - b[i + 2], cx = b[k] - b[i], cy = b[k + 1] - b[i + 1], cz = b[k + 2] - b[i + 2], x = ay * cz - az * cy, y = az * cx - ax * cz, z = ax * cy - ay * cx; for (const q of [i, j, k]) { N[q] += x; N[q + 1] += y; N[q + 2] += z; } }
    for (let v = 0; v < NP; v++) { const h = this.hash(b[v * 3], b[v * 3 + 1], b[v * 3 + 2]); this.vn[v] = this.vh[h]; this.vh[h] = v; }
  }
  private hash(x: number, y: number, z: number, i = 0, j = 0, k = 0): number { return ((Math.imul(Math.floor(x / 0.03) + i, 73856093) ^ Math.imul(Math.floor(y / 0.03) + j, 19349663) ^ Math.imul(Math.floor(z / 0.03) + k, 83492791)) >>> 0) & 65535; }
  /** -1 outside, else how far inside, metres; `near` gets the nearest point. */
  w = 0; l = 0; near = -1; at(x: number, y: number, z: number): number {
    const b = this.b, cy = Math.floor((y - this.y0) / 0.02), cz = Math.floor((z - this.z0) / 0.02); if (cy < 0 || cz < 0 || cy > 127 || cz > 127) return -1; y += 1.3e-6; z += 0.7e-6; let w = 0, l = 0;
    for (let n = this.head[cy * 128 + cz]; n >= 0; n = this.next[n]) { const t = this.tri[n], i = TRI[t] * 3, j = TRI[t + 1] * 3, k = TRI[t + 2] * 3, y1 = b[i + 1] - y, z1 = b[i + 2] - z, y2 = b[j + 1] - y, z2 = b[j + 2] - z, y3 = b[k + 1] - y, z3 = b[k + 2] - z, a = y2 * z3 - y3 * z2, c = y3 * z1 - y1 * z3, d = y1 * z2 - y2 * z1; if (!(a > 0 && c > 0 && d > 0) && !(a < 0 && c < 0 && d < 0)) continue; const s = a + c + d; if ((b[i] * a + b[j] * c + b[k] * d) / s > x) w += s > 0 ? 1 : -1; else l -= s > 0 ? 1 : -1; }
    this.w = w; this.l = l; if (w <= 0 || l <= 0) return -1; let best = 1e9; for (let R = 1; R < 5 && best > 1e8; R++) for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) for (let v = this.vh[this.hash(x, y, z, i, j, k)]; v >= 0; v = this.vn[v]) { const q = (b[v * 3] - x) ** 2 + (b[v * 3 + 1] - y) ** 2 + (b[v * 3 + 2] - z) ** 2; if (q < best && q < (R * 0.03) ** 2) { best = q; this.near = v; } } if (best > 1e8) return -1; const q = this.near * 3, N = this.n; return (x - b[q]) * N[q] + (y - b[q + 1]) * N[q + 1] + (z - b[q + 2]) * N[q + 2] > 0 ? -1 : Math.min(0.15, Math.sqrt(best));
  }
}
