/**
 * Where hair grows: for every ribbon of a haircut the three points of the head next to its root. The package looks through the whole head for each of some three thousand roots, a fifth of a
 * second for every haircut; a grid finds the same three in a hundredth of that. It asks its own notes first (`cut.near`), so here they are written before it asks.
 */
import * as THREE from 'three';
import type { Kit } from '../../../vendor/mmanager-people/people.js';

interface Head { first: ArrayLike<number>; middle: [number, number, number]; wide: number }
export interface Cut { id: string; rows: number; root: ArrayLike<number>[] | null; near: Map<string, { ids: Uint32Array; part: Float32Array }> }
/** The same as `nearest` in people.js, to the last bit. */
export function nearest(root: ArrayLike<number>[], rows: number, first: ArrayLike<number>, middle: readonly number[], size: number): { ids: Uint32Array; part: Float32Array } {
  const C = 0.006, grid = new Map<number, number[]>(), key = (x: number, y: number, z: number): number => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512, ids = new Uint32Array(rows * 3), part = new Float32Array(rows * 3);
  for (let v = 0; v < first.length; v += 3) { const k = key(Math.floor(first[v] / C), Math.floor(first[v + 1] / C) - 280, Math.floor(first[v + 2] / C)), l = grid.get(k); if (l) l.push(v); else grid.set(k, [v]); }
  for (let r = 0; r < rows; r++) {
    const x = root[0][r] * size + middle[0], y = root[1][r] * size + middle[1], z = root[2][r] * size + middle[2], X = Math.floor(x / C), Y = Math.floor(y / C) - 280, Z = Math.floor(z / C); const D = [9, 9, 9], V = [0, 0, 0]; let n = 0;
    // among points equally far the package keeps the one it meets first
    const look = (v: number): void => { const d = (first[v] - x) ** 2 + (first[v + 1] - y) ** 2 + (first[v + 2] - z) ** 2; let p = 3; while (p > 0 && (d < D[p - 1] || (d === D[p - 1] && v < V[p - 1] && p <= n))) p--; if (p === 3) return; for (let q = 2; q > p; q--) { D[q] = D[q - 1]; V[q] = V[q - 1]; } D[p] = d; V[p] = v; n = Math.min(3, n + 1); };
    let done = false; for (let R = 0; R < 6; R++) { if (n === 3 && D[2] < ((R - 1) * C) ** 2 && R > 0) { done = true; break; } for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const edge = Math.max(Math.abs(i), Math.abs(j)) === R ? 1 : R * 2 || 1; for (let k = -R; k <= R; k += edge) { const l = grid.get(key(X + i, Y + j, Z + k)); if (l) for (const v of l) look(v); } } }
    if (!done) { /* far from any skin, as on a braid */ D.fill(9); V.fill(0); n = 0; for (let v = 0; v < first.length; v += 3) look(v); }
    const w = D.map((d) => 1 / (Math.sqrt(d) + 1e-5)), all = w[0] + w[1] + w[2]; ids.set(V.map((v) => v / 3), r * 3); part.set(w.map((v) => v / all), r * 3);
  } return { ids, part };
}
class Notes extends Map<string, { ids: Uint32Array; part: Float32Array }> {
  constructor(private readonly cut: Cut, private readonly kit: Kit, private readonly heads: Map<string, Head>) { super(); }
  override has(model: string): boolean {
    if (super.has(model)) return true; const h = this.heads.get(model), c = this.cut; if (!h || !c.root) return false; const n = Number(/^h(\d+)$/.exec(c.id)?.[1] ?? 0), size = n >= 11 ? (model === 'coach_woman' ? (this.kit.data.coach.size as number) : 1) : h.wide / this.kit.data.eye;
    this.set(model, nearest(c.root, c.rows, h.first, h.middle, size)); return true;
  }
}
/** Teaches a kit to find roots quickly. */
export function quickRoots(kit: Kit): void {
  const heads = new Map<string, Head>(), model = kit.model.bind(kit), cut = kit.cut.bind(kit), done = new WeakSet<object>();
  kit.model = async (name) => { const s = await model(name); if (!heads.has(name)) { s.updateMatrixWorld(true); let first: ArrayLike<number> | null = null, eye: THREE.Vector3 | null = null; s.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).name === 'skin_head') first = m.geometry.attributes.position.array; if ((o as THREE.Bone).isBone && o.name === 'eye_l') eye = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld); }); if (first && eye) { const e = eye as THREE.Vector3; heads.set(name, { first, middle: [0, e.y, e.z], wide: e.x }); } } return s; };
  kit.cut = async (id) => { const c = (await cut(id)) as Cut; if (!done.has(c)) { done.add(c); c.near = new Notes(c, kit, heads); } return c; };
}
