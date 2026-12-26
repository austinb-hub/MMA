/**
 * Fewer triangles from the same corners (Garland and Heckbert, corners only ever move onto a neighbour), for the lists of corners that are worked out beforehand: tools/cast.ts, tools/lods.ts.
 * Corners that lie on one place are one point with several sides (a seam of the texture). A seam and an open edge only get shorter along themselves.
 */
export interface Plain { pos: ArrayLike<number>; tri: ArrayLike<number>; /** how unlike two corners are, square metres: colour, texture, bones */ unlike?: (a: number, b: number) => number; /** numbers of each corner that a triangle blends between its corners, in metres' worth: what is off in them counts like what is off in the shape */ blend?: { k: number; of: Float32Array }; /** corners that stay */ keep?: (i: number) => boolean; /** triangles there may shrink sooner (below 1) or later */ care?: (i: number) => number }
export interface Step { /** triangles wanted */ tris: number; /** or stop when a collapse would cost more than this, metres */ most?: number }
/** One list of corners for each step, coarser and coarser. */
export function simplify(m: Plain, steps: readonly Step[], /** told of every corner that goes: where to, and with which step */ told?: (from: number, to: number, step: number) => void): { index: Uint32Array; error: number }[] {
  const { pos } = m, N = pos.length / 3, at = new Map<string, number>(), pid = new Int32Array(N), wedges: number[][] = [], T = Array.from(m.tri), nt = T.length / 3; let np = 0;
  for (let i = 0; i < N; i++) { const k = `${Math.round(pos[i * 3] * 2e5)},${Math.round(pos[i * 3 + 1] * 2e5)},${Math.round(pos[i * 3 + 2] * 2e5)}`; let p = at.get(k); if (p === undefined) { at.set(k, (p = np++)); wedges.push([]); } pid[i] = p; wedges[p].push(i); }
  const X = new Float64Array(np * 3); for (let p = 0; p < np; p++) for (let c = 0; c < 3; c++) X[p * 3 + c] = pos[wedges[p][0] * 3 + c];
  const alive = new Uint8Array(nt), faces: Set<number>[] = Array.from({ length: np }, () => new Set()), Q = new Float64Array(np * 10), area = new Float64Array(np); let left = 0;
  const P = (t: number, k: number): number => pid[T[t * 3 + k]], cross = (a: number, b: number, c: number, o: number[]): void => { const ux = X[b * 3] - X[a * 3], uy = X[b * 3 + 1] - X[a * 3 + 1], uz = X[b * 3 + 2] - X[a * 3 + 2], vx = X[c * 3] - X[a * 3], vy = X[c * 3 + 1] - X[a * 3 + 1], vz = X[c * 3 + 2] - X[a * 3 + 2]; o[0] = uy * vz - uz * vy; o[1] = uz * vx - ux * vz; o[2] = ux * vy - uy * vx; };
  const plane = (p: number, n: number[], d: number, w: number): void => { const [a, b, c] = n, o = p * 10, v = [a * a, a * b, a * c, a * d, b * b, b * c, b * d, c * c, c * d, d * d]; for (let i = 0; i < 10; i++) Q[o + i] += v[i] * w; };
  const sideOf = new Map<number, { n: number; sides: Set<string>; t: number }>(), n = [0, 0, 0], key = (a: number, b: number): number => Math.min(a, b) * np + Math.max(a, b);
  for (let t = 0; t < nt; t++) {
    const a = P(t, 0), b = P(t, 1), c = P(t, 2); if (a === b || b === c || a === c) continue; alive[t] = 1; left++; for (const p of [a, b, c]) faces[p].add(t); cross(a, b, c, n); const l = Math.hypot(...n), A = l / 2; if (l > 1e-14) { const u = n.map((v) => v / l), d = -(u[0] * X[a * 3] + u[1] * X[a * 3 + 1] + u[2] * X[a * 3 + 2]); for (const [p, i] of [[a, 0], [b, 1], [c, 2]]) { const w = m.care?.(T[t * 3 + i]) ?? 1; plane(p, u, d, A * w * w); area[p] += A * w * w; } }
    for (let k = 0; k < 3; k++) { const u = T[t * 3 + k], v = T[t * 3 + (k + 1) % 3], q = key(pid[u], pid[v]), e = sideOf.get(q) ?? { n: 0, sides: new Set<string>(), t }; e.n++; e.sides.add(pid[u] < pid[v] ? `${u} ${v}` : `${v} ${u}`); sideOf.set(q, e); }
  }
  /** 0 inside, 1 on a seam, 2 on an open edge, 3 where more than two faces meet or that has to stay */ const kind = new Uint8Array(np), line = new Map<number, number>();
  for (const [q, e] of sideOf) { const a = Math.floor(q / np), b = q % np, k = e.n === 1 ? 2 : e.n > 2 ? 3 : e.sides.size > 1 ? 1 : 0; if (!k) continue; line.set(q, k); for (const p of [a, b]) kind[p] = Math.max(kind[p], k);
    if (k < 3) { cross(P(e.t, 0), P(e.t, 1), P(e.t, 2), n); const d = [0, 1, 2].map((c) => X[b * 3 + c] - X[a * 3 + c]), L2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, r = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]], l = Math.hypot(...r) || 1; for (let c = 0; c < 3; c++) r[c] /= l; for (const p of [a, b]) plane(p, r, -(r[0] * X[a * 3] + r[1] * X[a * 3 + 1] + r[2] * X[a * 3 + 2]), L2 * (k === 2 ? 4 : 0.6)); } }
  { const ends = new Int32Array(np); for (const q of line.keys()) { ends[Math.floor(q / np)]++; ends[q % np]++; } for (let p = 0; p < np; p++) if (kind[p] && ends[p] !== 2) kind[p] = 3; } if (m.keep) for (let p = 0; p < np; p++) if (wedges[p].some((w) => m.keep!(w))) kind[p] = 3;
  const err = (p: number, q: number): number => { const x = X[q * 3], y = X[q * 3 + 1], z = X[q * 3 + 2], o = p * 10; let e = 0; const v = [x * x, 2 * x * y, 2 * x * z, 2 * x, y * y, 2 * y * z, 2 * y, z * z, 2 * z, 1]; for (let i = 0; i < 10; i++) e += Q[o + i] * v[i]; return Math.max(0, e); };
  /** Which side of q each side of p becomes, or null if p may not go there. */
  const onto = (p: number, q: number): Map<number, number> | null => {
    if (kind[p] === 3) return null; if (kind[p] && line.get(key(p, q)) !== kind[p]) return null; const to = new Map<number, number>(), need = new Set<number>(); for (const t of faces[p]) { let w = -1, v = -1; for (let k = 0; k < 3; k++) { const i = T[t * 3 + k]; if (pid[i] === p) w = i; else if (pid[i] === q) v = i; } need.add(w); if (v >= 0) { if (to.has(w) && to.get(w) !== v) return null; to.set(w, v); } } for (const w of need) if (!to.has(w)) return null; return to;
  };
  const ring = (p: number): Set<number> => { const s = new Set<number>(); for (const t of faces[p]) for (let k = 0; k < 3; k++) if (P(t, k) !== p) s.add(P(t, k)); return s; }, o1 = [0, 0, 0], o2 = [0, 0, 0];
  const may = (p: number, q: number): boolean => { const a = ring(p), b = ring(q); let both = 0; for (const v of a) if (b.has(v)) both++; if (both !== (kind[p] === 2 ? 1 : 2)) return false; for (const t of faces[p]) { const v = [P(t, 0), P(t, 1), P(t, 2)]; if (v.includes(q)) continue; cross(v[0], v[1], v[2], o1); const w = v.map((x) => (x === p ? q : x)); cross(w[0], w[1], w[2], o2); const l1 = Math.hypot(...o1), l2 = Math.hypot(...o2); if (l2 < 1e-12 || (o1[0] * o2[0] + o1[1] * o2[1] + o1[2] * o2[2]) < 0.35 * l1 * l2) return false; /* no slivers */ const e = Math.max(...[0, 1, 2].map((i) => (X[w[i] * 3] - X[w[(i + 1) % 3] * 3]) ** 2 + (X[w[i] * 3 + 1] - X[w[(i + 1) % 3] * 3 + 1]) ** 2 + (X[w[i] * 3 + 2] - X[w[(i + 1) % 3] * 3 + 2]) ** 2)); if (l2 < 0.06 * e) return false; } return true; };
  // a heap of [cost, p, q, age of p, age of q]
  const heap: [number, number, number, number, number][] = [], age = new Int32Array(np), up = (e: (typeof heap)[number]): void => { let i = heap.push(e) - 1; while (i) { const j = (i - 1) >> 1; if (heap[j][0] <= e[0]) break; heap[i] = heap[j]; i = j; } heap[i] = e; }, pop = (): (typeof heap)[number] => { const r = heap[0], e = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let j = i * 2 + 1; if (j >= heap.length) break; if (j + 1 < heap.length && heap[j + 1][0] < heap[j][0]) j++; if (heap[j][0] >= e[0]) break; heap[i] = heap[j]; i = j; } heap[i] = e; } return r; };
  const B = m.blend, g1 = [0, 0, 0];
  /** What p had, against what the triangles that close over it will show there. */
  const slip = (p: number, q: number, to: Map<number, number>): number => {
    if (!B) return 0; let sum = 0; for (const [w, v] of to) {
      let best = 9, e = -1, ba = 0, bb = 0, bc = 0, ia = 0, ib = 0, ic = 0; for (const t of faces[p]) { const i = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]], k = i.indexOf(w); if (k < 0 || i.some((x) => pid[x] === q)) continue; const b = i[(k + 1) % 3], c = i[(k + 2) % 3], A = q, U = pid[b], V = pid[c]; cross(A, U, V, g1); const L = g1[0] ** 2 + g1[1] ** 2 + g1[2] ** 2; if (L < 1e-20) continue;
        const at = (x: number, y: number): number => { const ax = X[x * 3] - X[p * 3], ay = X[x * 3 + 1] - X[p * 3 + 1], az = X[x * 3 + 2] - X[p * 3 + 2], bx = X[y * 3] - X[p * 3], by = X[y * 3 + 1] - X[p * 3 + 1], bz = X[y * 3 + 2] - X[p * 3 + 2]; return ((ay * bz - az * by) * g1[0] + (az * bx - ax * bz) * g1[1] + (ax * by - ay * bx) * g1[2]) / L; }, a = at(U, V), u = at(V, A), z = at(A, U), out = Math.max(0, -a, -u, -z); if (out < best) { best = out; ba = Math.max(0, a); bb = Math.max(0, u); bc = Math.max(0, z); const n = ba + bb + bc; ba /= n; bb /= n; bc /= n; ia = v; ib = b; ic = c; e = 0; } }
      if (e < 0) { ia = ib = ic = v; ba = 1; bb = bc = 0; } for (let k = 0; k < B.k; k++) sum += (B.of[w * B.k + k] - ba * B.of[ia * B.k + k] - bb * B.of[ib * B.k + k] - bc * B.of[ic * B.k + k]) ** 2;
    } return sum;
  };
  const ask = (p: number, q: number): void => { const to = onto(p, q); if (!to) return; let un = slip(p, q, to); if (m.unlike) for (const [w, v] of to) un += m.unlike(w, v); up([err(p, q) + err(q, q) + un * area[p], p, q, age[p], age[q]]); };
  for (let p = 0; p < np; p++) for (const q of ring(p)) ask(p, q); const out: { index: Uint32Array; error: number }[] = []; let worst = 0;
  for (const [level, s] of steps.entries()) {
    while (left > s.tris && heap.length) {
      const e = heap[0], [c, p, q, ap, aq] = e; if (age[p] !== ap || age[q] !== aq) { pop(); continue; } const far = Math.sqrt(c / Math.max(1e-9, area[p])); if (s.most !== undefined && far > s.most) break; pop(); const to = onto(p, q); if (!to || !may(p, q)) continue; worst = Math.max(worst, far); if (told) for (const [w, v] of to) told(w, v, level);
      const near = ring(p); for (const t of [...faces[p]]) { const v = [P(t, 0), P(t, 1), P(t, 2)]; if (v.includes(q)) { alive[t] = 0; left--; for (const x of v) faces[x].delete(t); continue; } for (let k = 0; k < 3; k++) if (pid[T[t * 3 + k]] === p) T[t * 3 + k] = to.get(T[t * 3 + k])!; faces[q].add(t); } faces[p].clear();
      if (kind[p]) for (const v of near) { const k = line.get(key(p, v)); if (k === undefined) continue; line.delete(key(p, v)); if (v !== q) line.set(key(q, v), k); }
      for (let i = 0; i < 10; i++) Q[q * 10 + i] += Q[p * 10 + i]; area[q] += area[p]; age[p] = -1; age[q]++; for (const v of ring(q)) { ask(q, v); ask(v, q); }
    }
    const index: number[] = []; for (let t = 0; t < nt; t++) if (alive[t]) index.push(T[t * 3], T[t * 3 + 1], T[t * 3 + 2]); out.push({ index: Uint32Array.from(index), error: worst });
  } return out;
}
