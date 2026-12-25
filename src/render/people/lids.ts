/** Eyelids that are swollen: the edge of a lid stays an edge, and lashes go with the lid they grow from. */
import * as THREE from 'three';
import type { Swell } from '../gfx/swell';

/** Where each corner is with the eyes shut, in the size he stands at. */
function closed(g: THREE.BufferGeometry, grow: number): Float32Array { const p = Float32Array.from(g.attributes.position.array), b = g.morphAttributes.position?.find((x) => x.name === 'blink'); if (b) for (let i = 0; i < b.count; i++) { p[i * 3] += b.getX(i) * grow; p[i * 3 + 1] += b.getY(i) * grow; p[i * 3 + 2] += b.getZ(i) * grow; } return p; }
/** Every head of a model is cut the same, so this is looked for once. */ const grown = new Map<string, { root: Uint16Array; edge: Float32Array }>();
/** For each corner of the lashes the corner of the face it grows from: a hair is one piece, and its root is whatever of it is nearest to skin. */
export function rootsOf(face: THREE.BufferGeometry, lashes: THREE.BufferGeometry, grow: number): { root: Uint16Array; shut: Float32Array; edge: Float32Array } {
  const F = closed(face, grow), key = `${F.length} ${lashes.attributes.position.count}`, had = grown.get(key); if (had) return { ...had, shut: F };
  const L = closed(lashes, grow), n = L.length / 3, up = new Uint32Array(n).map((_, i) => i), top = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, I = lashes.index!.array;
  for (let k = 0; k < I.length; k += 3) { const a = top(I[k]); up[top(I[k + 1])] = a; up[top(I[k + 2])] = a; }
  let lo = 9, hi = -9, back = 9; for (let i = 0; i < n; i++) { lo = Math.min(lo, L[i * 3 + 1]); hi = Math.max(hi, L[i * 3 + 1]); back = Math.min(back, L[i * 3 + 2]); } const near: number[] = []; for (let i = 0; i < F.length / 3; i++) if (F[i * 3 + 1] > lo - 0.012 && F[i * 3 + 1] < hi + 0.012 && F[i * 3 + 2] > back - 0.004) near.push(i);
  const best = new Map<number, [number, number, number]>(); for (let i = 0; i < n; i++) { const t = top(i); let b = best.get(t) ?? [9, 0, 0]; for (const j of near) { const d = (F[j * 3] - L[i * 3]) ** 2 + (F[j * 3 + 1] - L[i * 3 + 1]) ** 2 + (F[j * 3 + 2] - L[i * 3 + 2]) ** 2; if (d < b[0]) b = [d, j, i]; } best.set(t, b); }
  const edge = new Float32Array(F.length / 3).fill(1), rims = [...best.values()].map((b) => b[1]); for (const j of near) { let d = 9; for (const r of rims) d = Math.min(d, Math.hypot(F[j * 3] - F[r * 3], F[j * 3 + 1] - F[r * 3 + 1], F[j * 3 + 2] - F[r * 3 + 2])); const t = Math.min(1, d / 0.009); edge[j] = 0.45 + 0.55 * t * t * (3 - 2 * t); }
  const o = { root: new Uint16Array(n).map((_, i) => best.get(top(i))![1]), edge }; grown.set(key, o); return { ...o, shut: F };
}
/** Carries lashes along: the same attribute as the skin has, but as a way to go instead of a height and a lean. `from`: the middle of the skull, away from which a face swells. */
export class Lashes {
  readonly attr: THREE.BufferAttribute; private readonly n: Float32Array;
  constructor(shut: Float32Array, private readonly root: Uint16Array, from: THREE.Vector3) {
    this.attr = new THREE.BufferAttribute(new Int16Array(root.length * 4), 4, true); this.attr.setUsage(THREE.DynamicDrawUsage); const v = new THREE.Vector3(); this.n = new Float32Array(root.length * 3); root.forEach((r, i) => { v.fromArray(shut, r * 3).sub(from).normalize().toArray(this.n, i * 3); });
  }
  follow(s: Swell): void { const a = this.attr.array as Int16Array, d = s.attr.array as Int16Array; this.root.forEach((r, i) => { const h = d[r * 4]; for (let c = 0; c < 3; c++) a[i * 4 + c] = h * this.n[i * 3 + c]; }); this.attr.needsUpdate = true; }
}
