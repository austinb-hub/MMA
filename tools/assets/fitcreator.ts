/**
 * Finds the creator settings that come closest to the bodies of the eight (public/assets/bodies): prints a row for LOOKS in
 * src/data/presets.ts per man, and how far his skin then is from the original.
 *   npx tsx tools/assets/fitcreator.ts [0,1,...]
 */
import { readFileSync } from 'node:fs';
import { RANGE, fatRange, type CustomSpec, type Field } from '../../src/shared/custom';
import { ROSTER } from '../../src/data/roster';
import { presetOf } from '../../src/data/presets';
import { ASSETS, loadRaw, nodeKit } from '../../src/render/body/loadNode';
import { PLAIN } from '../../src/render/body/shape';

const raw = loadRaw(), kit = nodeKit(), NP = raw.positions, who = process.argv[2] ? process.argv[2].split(',').map(Number) : [0, 1, 2, 3, 4, 5, 6, 7];
const baked = (id: string): Float32Array => { const b = readFileSync(`${ASSETS}bodies/${id}.bin`), rb = raw.bodies[id], q = new Uint16Array(b.buffer.slice(b.byteOffset, b.byteOffset + NP * 6)); return Float32Array.from(q, (v, i) => rb.lo[i % 3] + (v / 65535) * (rb.hi[i % 3] - rb.lo[i % 3])); };
// A face is what one knows a man by, and it is small: its points count for more. Hands and feet are only bent differently.
const face = kit.share(['head', 'jaw']), ends = kit.share(raw.bones.map((b) => b.name).filter((n) => /^(hand|f\d|foot|toe)/.test(n))), wt = Float32Array.from(face, (f, i) => 1 + 5 * f - 0.8 * ends[i]);
const cols = new Map<string, [Float32Array | null, Float32Array | null]>(); for (const f of PLAIN) cols.set(f, [kit.travel(f + '+'), kit.travel(f + '-')]);
for (let i = 0; i < 6; i++) cols.set(`form${i}`, [kit.travel(`form${i}+`), null]);
// Where a bone sits is settled by height, reach and legs, not by the sliders. What is left of such differences is taken out bone by bone, or a chin would be pulled forward to make up for a neck.
const loose = raw.bones.map((b) => kit.share([b.name])), carry = raw.bones.map((_, j) => { let q = 0; for (let i = 0; i < NP; i++) q += wt[i] * loose[j][i] ** 2; return q; });
const settle = (r: Float32Array): void => { for (let n = 0; n < 3; n++) loose.forEach((L, j) => { if (carry[j] < 1e-3) return; const d = [0, 0, 0]; for (let i = 0; i < NP; i++) if (L[i]) for (let c = 0; c < 3; c++) d[c] += wt[i] * L[i] * r[i * 3 + c]; for (let i = 0; i < NP; i++) if (L[i]) for (let c = 0; c < 3; c++) r[i * 3 + c] -= (L[i] * d[c]) / carry[j]; }); };
const apart = (a0: Float32Array, b: Float32Array): number[] => { const a = Float32Array.from(a0, (v, i) => v - b[i]); settle(a); const e: number[] = [], g: number[] = []; for (let i = 0; i < NP; i++) { const d = Math.hypot(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]) * 1000; e.push(d); if (face[i] > 0.9) g.push(d); } e.sort((x, y) => x - y); g.sort((x, y) => x - y); return [e[e.length >> 1], e[Math.floor(e.length * 0.9)], g[g.length >> 1], g[Math.floor(g.length * 0.9)]]; };
const cost = (a0: Float32Array, b: Float32Array): number => { const a = Float32Array.from(a0, (v, i) => v - b[i]); settle(a); let c = 0; for (let i = 0; i < NP; i++) c += wt[i] * (a[i * 3] ** 2 + a[i * 3 + 1] ** 2 + a[i * 3 + 2] ** 2); return c; };
for (const m of who) {
  const want = baked(ROSTER[m].id), base = presetOf(m); base.lop = m; base.uneven = 67; let best: [number, CustomSpec] = [1e9, base];
  for (let fat = Math.max(fatRange(base.height, base.weight)[0], base.fat - 3); fat <= base.fat + 5; fat += 2) for (const form of [0, 1, 2, 3, 4, 5]) {
    if (best[0] < 1e9 && fat !== base.fat && form !== best[1].form) continue;
    const s: CustomSpec = { ...base, fat, form, formk: 0 }; for (const f of PLAIN) s[f] = f === 'cauli' ? base.cauli : f === 'broken' ? 0 : 0;
    for (let round = 0; round < 3; round++) {
      const now = kit.build(s).pos, k = s.height / 180, r = new Float32Array(NP * 3); for (let i = 0; i < r.length; i++) r[i] = (want[i] - now[i]) / k;
      for (let sweep = 0; sweep < 14; sweep++) { settle(r); for (const [f, [up, down]] of cols) {
        if (f === 'cauli' || f.startsWith('form') && f !== `form${form}`) continue; const key = (f.startsWith('form') ? 'formk' : f) as Field, cur = s[key] / 100, D0 = cur >= 0 ? up : down, a0 = Math.abs(cur); let top = -1, to = 0, on: Float32Array | null = null; if (D0 && a0) for (let i = 0; i < r.length; i++) r[i] += D0[i] * a0;
        for (const [D, sg] of [[up, 1], [down, -1]] as const) { if (!D || (sg < 0 && RANGE[key][0] >= 0)) continue; let dr = 0, dd = 0; for (let i = 0; i < NP; i++) { const w = wt[i], o = i * 3; dr += w * (D[o] * r[o] + D[o + 1] * r[o + 1] + D[o + 2] * r[o + 2]); dd += w * (D[o] * D[o] + D[o + 1] * D[o + 1] + D[o + 2] * D[o + 2]); } dd += 6e-4; const x = Math.min(1, Math.max(0, dr / dd)), gain = 2 * x * dr - x * x * dd; if (gain > top) { top = gain; to = x * sg; on = D; } }
        s[key] = Math.round(to * 100); const a = Math.abs(s[key] / 100); if (on && a) for (let i = 0; i < r.length; i++) r[i] -= on[i] * a;
      } }
    }
    const c = cost(kit.build(s).pos, want); if (c < best[0]) best = [c, s];
  }
  const s = best[1], b = kit.build(s), a = apart(b.pos, want), names = [...PLAIN, 'form', 'formk', 'lop', 'uneven', 'fat'] as Field[];
  console.log(`  /* ${ROSTER[m].last}: skin ${a[0].toFixed(1)} mm apart in the middle, ${a[1].toFixed(1)} at nine in ten; face ${a[2].toFixed(1)} and ${a[3].toFixed(1)}; ${b.kg.toFixed(0)} kg */\n  { ${names.filter((f) => s[f] !== RANGE[f][2]).map((f) => `${f}: ${s[f]}`).join(', ')} },`);
}
