/**
 * Writes public/assets/contact/cast.bin: who throws a shadow, in few triangles. Our own closed skin (13,380 points, the same mesh for everybody) with most of its points left out; which are
 * kept never depends on the man, only where they are. src/render/people/cast.ts puts his clothes over it.   npx tsx tools/cast.ts [triangles]
 */
import { writeFileSync } from 'node:fs';
import { nodeBase } from '../src/render/people/node';
import { weldSkin } from '../src/render/anim/solid';
import { simplify } from './simplify';

const S = nodeBase(), { tri, bi, bw } = weldSkin(S.S), want = +(process.argv[2] ?? 3200), hand = new Set(Object.entries(S.id).filter(([n]) => /^(f\d|hand)/.test(n)).map(([, i]) => i)), inner = new Set(S.S.raw.skin.inner);
/** Bones share a bend: points that go with other bones are kept apart. */
const unlike = (a: number, b: number): number => { let d = 0; for (let c = 0; c < 4; c++) { for (const [x, y] of [[a, b], [b, a]]) { const w = bw[x * 4 + c]; if (!w) continue; let o = 0; for (let k = 0; k < 4; k++) if (bi[y * 4 + k] === bi[x * 4 + c]) o += bw[y * 4 + k]; d += Math.max(0, w - o); } } return (d / 510) ** 2 * 0.00012; };
const [{ index, error }] = simplify({ pos: S.rest, tri, unlike, care: (i) => (inner.has(i) ? 0.05 : hand.has(bi[i * 4]) ? 0.8 : 1) }, [{ tris: want }]);
const ids = [...new Set(index)].sort((a, b) => a - b), at = new Map(ids.map((v, i) => [v, i])), out = new Uint16Array(2 + ids.length + index.length); out[0] = ids.length; out[1] = index.length / 3; out.set(ids, 2); index.forEach((v, i) => { out[2 + ids.length + i] = at.get(v)!; });
writeFileSync('public/assets/contact/cast.bin', new Uint8Array(out.buffer)); console.log(`${ids.length} points, ${index.length / 3} triangles, ${(out.byteLength / 1024).toFixed(0)} KB, off by ${(error * 1000).toFixed(1)} mm`);
