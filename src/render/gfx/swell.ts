/**
 * Swelling as shape: how far each vertex of the skin stands out and how its normal leans, worked out when a level
 * changes and sent as one small attribute. Skin, beard and hair share it, so whiskers ride on a swollen jaw.
 */
import * as THREE from 'three';
import { Spot } from '../../shared/ids';
import type { FighterState } from '../../shared/state';
import type { Rig } from '../body/rig';

/** Full scale of the packed height, metres. */
export const SWELL_MAX = 0.02;
/** Each lump: offset from the spot in metres (outward, up, forward), radius, height, width against height. A spot swells as several lumps, because fluid gathers under loose skin and not round the knuckle that caused it. */
type Lump = readonly [number, number, number, number, number, number];
const EYE: Lump[] = [[0.002, 0.004, 0, 0.015, 0.0085, 1.35], [0.004, -0.019, 0, 0.0135, 0.006, 1.5], [0.012, 0.011, 0, 0.016, 0.005, 1.3]];
const LUMPS: Record<number, Lump[]> = {
  [Spot.LeftEye]: EYE, [Spot.RightEye]: EYE, [Spot.Nose]: [[0, 0.004, 0, 0.014, 0.0032, 1.5], [0, -0.012, 0, 0.012, 0.0022, 1.7]], [Spot.Mouth]: [[0.006, 0.006, 0, 0.0115, 0.0042, 1.5], [0.012, -0.01, 0, 0.012, 0.0045, 1.4]],
  [Spot.LeftCheek]: [[0.004, 0.002, 0, 0.023, 0.0085, 1.2], [-0.006, 0.014, 0, 0.014, 0.0035, 1.4]], [Spot.RightCheek]: [[0.004, 0.002, 0, 0.023, 0.0085, 1.2], [-0.006, 0.014, 0, 0.014, 0.0035, 1.4]], [Spot.Forehead]: [[0.004, 0.004, 0, 0.018, 0.0095, 1.15]],
  [Spot.LeftEar]: [[0, 0.004, 0, 0.022, 0.0045, 1]], [Spot.RightEar]: [[0, 0.004, 0, 0.022, 0.0045, 1]], [Spot.LeftRibs]: [[0, 0, 0, 0.055, 0.0035, 1.3]], [Spot.RightRibs]: [[0, 0, 0, 0.055, 0.0035, 1.3]], [Spot.Liver]: [[0, 0, 0, 0.055, 0.0025, 1.2]], [Spot.Solar]: [],
  [Spot.LeftThigh]: [[0, 0.01, 0, 0.066, 0.0095, 0.8]], [Spot.RightThigh]: [[0, 0.01, 0, 0.066, 0.0095, 0.8]], [Spot.LeftCalf]: [[0, 0, 0.01, 0.046, 0.0085, 0.75]], [Spot.RightCalf]: [[0, 0, 0.01, 0.046, 0.0085, 0.75]], [Spot.LeftForearm]: [[0, 0, 0, 0.036, 0.0055, 0.8]], [Spot.RightForearm]: [[0, 0, 0, 0.036, 0.0055, 0.8]],
};
interface Part { v: Uint16Array; h: Float32Array; n: Float32Array }

export class Swell {
  readonly attr: THREE.BufferAttribute; private readonly d: Int16Array; private readonly parts: Part[] = []; private readonly now = new Float32Array(Spot.COUNT); private readonly hF: Float32Array; private readonly nF: Float32Array;
  /** `lids`: where each corner is with the eyes shut, which is how a swollen eye is, and how much of the lump is left there: the edge of a lid stays thin */
  constructor(geo: THREE.BufferGeometry, rig: Rig, lids?: { shut: Float32Array; edge: Float32Array }) {
    const P = geo.attributes.position.array, N = geo.attributes.normal.array, V = geo.attributes.position.count; this.d = new Int16Array(V * 4); this.hF = new Float32Array(V); this.nF = new Float32Array(V * 3); this.attr = new THREE.BufferAttribute(this.d, 4, true); this.attr.setUsage(THREE.DynamicDrawUsage);
    for (let s = 0; s < Spot.COUNT; s++) {
      const c = rig.body.spots[s].p, sg = Math.sign(c[0]) || 1, eye = lids && (s === Spot.LeftEye || s === Spot.RightEye) ? lids : null, A = eye?.shut ?? P, v: number[] = [], h: number[] = [], n: number[] = [];
      let far = 0; for (const [ox, oy, oz, r, , w] of LUMPS[s]) far = Math.max(far, 2.24 * r * Math.max(1, w) + Math.hypot(ox, oy, oz)); if (!far) { this.parts.push({ v: new Uint16Array(0), h: new Float32Array(0), n: new Float32Array(0) }); continue; }
      for (let i = 0; i < V; i++) {
        if (Math.abs(A[i * 3 + 1] - c[1]) > far || Math.abs(A[i * 3 + 2] - c[2]) > far || Math.abs(A[i * 3] - c[0]) > far) continue; let H = 0, a = 0, b = 0, g = 0; const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
        for (const [ox, oy, oz, r, top, w] of LUMPS[s]) {
          const x = (A[i * 3] - c[0] - sg * ox) / w, y = A[i * 3 + 1] - c[1] - oy, z = A[i * 3 + 2] - c[2] - oz, q = (x * x + y * y + z * z) / (r * r); if (q > 5) continue;
          // the skin wraps round the skull: only what faces the same way as the spot belongs to the lump
          const k = nx * rig.body.spots[s].n[0] + ny * rig.body.spots[s].n[1] + nz * rig.body.spots[s].n[2], face = eye ? 1 : Math.min(1, Math.max(0, (k + 0.1) / 0.5)), e = top * Math.exp(-q) * face, d = (x / w) * nx + y * ny + z * nz, m = (2 * e) / (r * r); H += e; a += m * (x / w - nx * d); b += m * (y - ny * d); g += m * (z - nz * d);
        } if (eye) { const e = eye.edge[i]; H *= e; a *= e; b *= e; g *= e; } if (H > 2e-5) { v.push(i); h.push(H); n.push(a, b, g); }
      } this.parts.push({ v: Uint16Array.from(v), h: Float32Array.from(h), n: Float32Array.from(n) });
    }
  }
  /** True when the shape changed. Steps of 1/20 of a lump are under half a millimetre. */
  update(f: FighterState): boolean {
    let diff = false; for (let s = 0; s < Spot.COUNT; s++) { const q = Math.round(Math.min(1, f.swelling[s]) * 20) / 20; if (q !== this.now[s]) { this.now[s] = q; diff = true; } } if (!diff) return false;
    this.hF.fill(0); this.nF.fill(0); for (let s = 0; s < Spot.COUNT; s++) { const k = this.now[s], p = this.parts[s]; if (k > 0) for (let j = 0; j < p.v.length; j++) { const i = p.v[j]; this.hF[i] += p.h[j] * k; this.nF[i * 3] += p.n[j * 3] * k; this.nF[i * 3 + 1] += p.n[j * 3 + 1] * k; this.nF[i * 3 + 2] += p.n[j * 3 + 2] * k; } }
    const c = (x: number): number => Math.round(Math.min(1, Math.max(-1, x)) * 32767); for (let i = 0; i < this.hF.length; i++) { this.d[i * 4] = c(this.hF[i] / SWELL_MAX); this.d[i * 4 + 1] = c(this.nF[i * 3] / 2); this.d[i * 4 + 2] = c(this.nF[i * 3 + 1] / 2); this.d[i * 4 + 3] = c(this.nF[i * 3 + 2] / 2); }
    this.attr.needsUpdate = true; return true;
  }
}
