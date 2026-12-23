/**
 * Software rasteriser for judging poses without a browser: skins the real meshes with the same dual-quaternion
 * maths as the shader, shades them with two lights and writes PNGs. About 60 ms per view.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { ASSETS, loadRaw, nodeShape, nodeSkin } from '../../src/render/body/loadNode';
import type { Pose } from '../../src/render/anim/solver';
import { ROSTER } from '../../src/data/roster';

export interface Mesh { pos: Float32Array; index: Uint16Array; bi: Uint8Array; bw: Uint8Array; of: Uint16Array; n: number }
const cache = new Map<string, Mesh>();
export function loadMesh(id: string): Mesh {
  const hit = cache.get(id); if (hit) return hit;
  const raw = loadRaw(), sh = readFileSync(`${ASSETS}bodies/shared.bin`), T = raw.tris * 3, V = raw.verts; let o = 0;
  const u16 = (n: number): Uint16Array => { const a = new Uint16Array(sh.buffer.slice(sh.byteOffset + o, sh.byteOffset + o + n * 2)); o += n * 2; return a; };
  const index = u16(T), of = u16(V); o += V * 4; const bi = new Uint8Array(sh.subarray(o, o + V * 4)); o += V * 4; const bw = new Uint8Array(sh.subarray(o, o + V * 4));
  const b = raw.bodies[id], f = readFileSync(`${ASSETS}bodies/${id}.bin`), q = new Uint16Array(f.buffer.slice(f.byteOffset, f.byteOffset + raw.positions * 6)), pos = new Float32Array(V * 3);
  for (let i = 0; i < V; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = b.lo[k] + (q[of[i] * 3 + k] / 65535) * (b.hi[k] - b.lo[k]);
  const m = { pos, index, bi, bw, of, n: V }; cache.set(id, m); return m;
}
/** Clothes as a mesh of their own (kit.py's output), for checking fit in any pose. */
export function loadKit(id: string): Mesh {
  const M = JSON.parse(readFileSync(`${ASSETS}kit/kit.json`, 'utf8'))[id] as { kv: number; kt: number }, f = readFileSync(`${ASSETS}kit/${id}.bin`), at = (o: number, n: number): ArrayBuffer => f.buffer.slice(f.byteOffset + o, f.byteOffset + o + n) as ArrayBuffer, n = M.kv;
  const t = new Uint32Array(at(n * 32, M.kt * 12)), of = new Uint16Array(n); for (let i = 0; i < n; i++) of[i] = i; return { pos: new Float32Array(at(0, n * 12)), bi: new Uint8Array(at(n * 20, n * 4)), bw: new Uint8Array(at(n * 24, n * 4)), index: Uint16Array.from(t), of, n };
}
export function skin(m: Mesh, p: Pose, out = new Float32Array(m.n * 3)): Float32Array {
  const nb = p.rig.n, R = p.rig.rest, dq = new Float64Array(nb * 8);
  for (let i = 0; i < nb; i++) { // real part = rotation, dual part = half translation * rotation
    const q = p.W[i], t = p.P[i], x = R[i * 3], y = R[i * 3 + 1], z = R[i * 3 + 2], ax = 2 * (q[1] * z - q[2] * y), ay = 2 * (q[2] * x - q[0] * z), az = 2 * (q[0] * y - q[1] * x);
    const tx = t[0] - (x + q[3] * ax + q[1] * az - q[2] * ay), ty = t[1] - (y + q[3] * ay + q[2] * ax - q[0] * az), tz = t[2] - (z + q[3] * az + q[0] * ay - q[1] * ax);
    dq.set([q[0], q[1], q[2], q[3], 0.5 * (tx * q[3] + ty * q[2] - tz * q[1]), 0.5 * (-tx * q[2] + ty * q[3] + tz * q[0]), 0.5 * (tx * q[1] - ty * q[0] + tz * q[3]), 0.5 * (-tx * q[0] - ty * q[1] - tz * q[2])], i * 8);
  }
  const a = new Float64Array(8);
  for (let v = 0; v < m.n; v++) {
    a.fill(0); const b0 = m.bi[v * 4] * 8;
    for (let k = 0; k < 4; k++) { let w = m.bw[v * 4 + k] / 255; if (!w) continue; const b = m.bi[v * 4 + k] * 8; if (dq[b] * dq[b0] + dq[b + 1] * dq[b0 + 1] + dq[b + 2] * dq[b0 + 2] + dq[b + 3] * dq[b0 + 3] < 0) w = -w; for (let j = 0; j < 8; j++) a[j] += dq[b + j] * w; }
    const l = 1 / Math.hypot(a[0], a[1], a[2], a[3]); for (let j = 0; j < 8; j++) a[j] *= l;
    const x = m.pos[v * 3], y = m.pos[v * 3 + 1], z = m.pos[v * 3 + 2], [qx, qy, qz, qw, dx, dy, dz, dw] = a;
    const ux = 2 * (qy * z - qz * y), uy = 2 * (qz * x - qx * z), uz = 2 * (qx * y - qy * x);
    out[v * 3] = x + qw * ux + qy * uz - qz * uy + 2 * (qw * dx - dw * qx + qy * dz - qz * dy);
    out[v * 3 + 1] = y + qw * uy + qz * ux - qx * uz + 2 * (qw * dy - dw * qy + qz * dx - qx * dz);
    out[v * 3 + 2] = z + qw * uz + qx * uy - qy * ux + 2 * (qw * dz - dw * qz + qx * dy - qy * dx);
  }
  return out;
}
export interface Cam { eye: number[]; at: number[]; fov?: number }
export class Sheet {
  readonly px: Uint8Array;
  constructor(readonly w: number, readonly h: number) { this.px = new Uint8Array(w * h * 3).fill(28); }
  save(path: string): void {
    const raw = Buffer.alloc((this.w * 3 + 1) * this.h); for (let y = 0; y < this.h; y++) raw.set(this.px.subarray(y * this.w * 3, (y + 1) * this.w * 3), y * (this.w * 3 + 1) + 1);
    const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
    const chunk = (t: string, d: Buffer): Buffer => { const b = Buffer.concat([Buffer.from(t), d]); let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); const o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE(~c >>> 0, b.length + 4); return o; };
    const h = Buffer.alloc(13); h.writeUInt32BE(this.w, 0); h.writeUInt32BE(this.h, 4); h[8] = 8; h[9] = 2;
    writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', h), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
  }
  /** Draw bodies into a tile. */
  tile(X: number, Y: number, W: number, H: number, cam: Cam, bodies: { v: Float32Array; m: Mesh; rgb: number[]; pose?: Pose }[], dots: { p: ArrayLike<number>; rgb: number[] }[] = [], /** 0..1 light that reaches the canvas at x, z: contact shadows show who floats */ lit?: (x: number, z: number) => number): void {
    const n3 = (a: number[]): number[] => { const l = Math.hypot(...a); return a.map((x) => x / l); }, cr = (a: number[], b: number[]): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const f = n3(cam.at.map((x, i) => x - cam.eye[i])), r = n3(cr(f, Math.abs(f[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0])), u = cr(r, f), s = H / 2 / Math.tan(((cam.fov ?? 32) * Math.PI) / 360), Z = new Float32Array(W * H).fill(1e9), px = this.px, SW = this.w;
    const proj = (x: number, y: number, z: number): [number, number, number] => { const a = x - cam.eye[0], b = y - cam.eye[1], c = z - cam.eye[2], d = a * f[0] + b * f[1] + c * f[2]; return [W / 2 + ((a * r[0] + b * r[1] + c * r[2]) / d) * s, H / 2 - ((a * u[0] + b * u[1] + c * u[2]) / d) * s, d]; };
    // canvas with half-metre grid
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const a = (x + 0.5 - W / 2) / s, b = -(y + 0.5 - H / 2) / s, d = [f[0] + r[0] * a + u[0] * b, f[1] + r[1] * a + u[1] * b, f[2] + r[2] * a + u[2] * b], o = ((Y + y) * SW + X + x) * 3; let c = 46;
      if (d[1] < -1e-3) { const t = -cam.eye[1] / d[1], gx = cam.eye[0] + d[0] * t, gz = cam.eye[2] + d[2] * t; Z[y * W + x] = t; const e = 0.006 * t * 0.3; c = Math.abs(gx * 2 - Math.round(gx * 2)) < e || Math.abs(gz * 2 - Math.round(gz * 2)) < e ? 120 : 150; if (t > 14) c = 46; else if (lit) c *= lit(gx, gz); }
      px[o] = c; px[o + 1] = c; px[o + 2] = c;
    }
    const L1 = n3([0.5, 1, 0.35]), L2 = n3([-0.7, 0.3, -0.6]);
    for (const b of bodies) {
      const N = b.m.n, S = new Float32Array(N * 3), v = b.v, nm = new Float32Array(N * 3), I = b.m.index, O = b.m.of;
      for (let i = 0; i < N; i++) { const p = proj(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]); S[i * 3] = p[0]; S[i * 3 + 1] = p[1]; S[i * 3 + 2] = p[2]; }
      for (let t = 0; t < I.length; t += 3) { const i = I[t] * 3, j = I[t + 1] * 3, k = I[t + 2] * 3, ax = v[j] - v[i], ay = v[j + 1] - v[i + 1], az = v[j + 2] - v[i + 2], bx = v[k] - v[i], by = v[k + 1] - v[i + 1], bz = v[k + 2] - v[i + 2], nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; for (const h of [i, j, k]) { const q = O[h / 3] * 3; nm[q] += nx; nm[q + 1] += ny; nm[q + 2] += nz; } }
      for (let i = 0; i < N * 3; i += 3) { const l = Math.hypot(nm[i], nm[i + 1], nm[i + 2]) || 1; nm[i] /= l; nm[i + 1] /= l; nm[i + 2] /= l; }
      for (let t = 0; t < I.length; t += 3) {
        const i = I[t] * 3, j = I[t + 1] * 3, k = I[t + 2] * 3, a = O[I[t]] * 3, c = O[I[t + 1]] * 3, e = O[I[t + 2]] * 3; if (S[i + 2] < 0.05 || S[j + 2] < 0.05 || S[k + 2] < 0.05) continue;
        const x0 = S[i], y0 = S[i + 1], x1 = S[j], y1 = S[j + 1], x2 = S[k], y2 = S[k + 1], A = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (A >= 0) continue; // back faces
        const mx = Math.max(0, Math.floor(Math.min(x0, x1, x2))), Mx = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2))), my = Math.max(0, Math.floor(Math.min(y0, y1, y2))), My = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
        for (let y = my; y <= My; y++) for (let x = mx; x <= Mx; x++) {
          const px_ = x + 0.5, py = y + 0.5, w0 = ((x1 - px_) * (y2 - py) - (x2 - px_) * (y1 - py)) / A, w1 = ((x2 - px_) * (y0 - py) - (x0 - px_) * (y2 - py)) / A, w2 = 1 - w0 - w1; if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const z = w0 * S[i + 2] + w1 * S[j + 2] + w2 * S[k + 2], zi = y * W + x; if (z >= Z[zi]) continue; Z[zi] = z;
          const nx = w0 * nm[a] + w1 * nm[c] + w2 * nm[e], ny = w0 * nm[a + 1] + w1 * nm[c + 1] + w2 * nm[e + 1], nz = w0 * nm[a + 2] + w1 * nm[c + 2] + w2 * nm[e + 2];
          const l = 0.22 + 0.72 * Math.max(0, nx * L1[0] + ny * L1[1] + nz * L1[2]) + 0.3 * Math.max(0, nx * L2[0] + ny * L2[1] + nz * L2[2]), o = ((Y + y) * SW + X + x) * 3;
          px[o] = Math.min(255, b.rgb[0] * l); px[o + 1] = Math.min(255, b.rgb[1] * l); px[o + 2] = Math.min(255, b.rgb[2] * l);
        }
      }
    }
    for (const d of dots) { const p = proj(d.p[0], d.p[1], d.p[2]); if (p[2] < 0.05) continue; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const a = Math.round(p[0] + x), c = Math.round(p[1] + y); if (a < 0 || c < 0 || a >= W || c >= H) continue; const o = ((Y + c) * SW + X + a) * 3; px[o] = d.rgb[0]; px[o + 1] = d.rgb[1]; px[o + 2] = d.rgb[2]; } }
  }
}
export const BLUE = [150, 185, 235], RED = [240, 165, 140];
export const meshOf = (roster: number): Mesh => { const code = ROSTER[roster].code; return code ? own(code) : loadMesh(ROSTER[roster].id); };
/** Somebody out of the creator. */
function own(code: string): Mesh { const hit = cache.get(code); if (hit) return hit; const S = nodeSkin(), b = nodeShape(code), of = S.of as Uint16Array, n = of.length, pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = b.pos[of[i] * 3 + k]; const m = { pos, index: S.index as Uint16Array, of, bi: S.bi as Uint8Array, bw: S.bw as Uint8Array, n }; cache.set(code, m); return m; }
export const orbit = (at: number[], yaw: number, pitch: number, d: number, fov = 32): Cam => ({ at, fov, eye: [at[0] + Math.sin(yaw) * Math.cos(pitch) * d, at[1] + Math.sin(pitch) * d, at[2] + Math.cos(yaw) * Math.cos(pitch) * d] });
