/**
 * (`--shift` moves the camera along the line between them, `--far` moves it away.)
 * Pictures of weight: one situation of `tools/probe/weightCases.ts`, seen from a camera that does not move, so that it shows who goes where. No browser.
 *   npx tsx tools/assets/weigh.ts cross --fighters 0,1 --t -8,-4,0,3,6,10,16,24,34,48 --view side --out /tmp/cross.png
 */
import { ROSTER } from '../../src/data/roster';
import { run } from '../probe/weightCases';
import { BLUE, RED, Sheet, meshOf, orbit, skin } from './soft';
void ROSTER;
const argv = process.argv.slice(2), keys: string[] = [], opt: Record<string, string> = {}; for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[++i]; else keys.push(argv[i]);
const F = (opt.fighters ?? '0,1').split(',').map(Number) as [number, number], T = (opt.t ?? '-8,-4,0,3,6,10,16,24,34,48').split(',').map(Number), W = +(opt.w ?? 230), H = +(opt.h ?? 270), A: Record<string, number[]> = { side: [-Math.PI / 2, 0.07, 4.1], other: [Math.PI / 2, 0.07, 4.1], three: [-0.9, 0.17, 4.1] }, v = A[opt.view ?? 'side'], mesh = F.map(meshOf), sheet = new Sheet(T.length * W, keys.length * H);
const early: { v: Float32Array; m: ReturnType<typeof meshOf>; rgb: number[] }[][] = [];
keys.forEach((k, row) => { let c: number[] | null = null, n = 0, i = 0; const lead = -T[0]; run(k, F, 40, ({ s, an, t }) => { if (t === -999) { early.push([0, 1].map((q) => ({ v: skin(mesh[q], an.pose(q)), m: mesh[q], rgb: q ? RED : BLUE }))); if (early.length > lead) early.shift(); return; } const [a, b] = s.fighters; if (!c) c = [(a.x + b.x) / 2, 0.92, (a.z + b.z) / 2 + +(opt.shift ?? 0)]; const cam = orbit(c, v[0], v[1], +(opt.far ?? v[2])); if (t === 0) while (T[n] < 0) { const e = early[early.length + T[n]]; if (e) sheet.tile(n * W, row * H, W, H, cam, e); n++; } while (T[n] === t) { sheet.tile(n * W, row * H, W, H, cam, [0, 1].map((q) => ({ v: skin(mesh[q], an.pose(q)), m: mesh[q], rgb: q ? RED : BLUE }))); n++; } i++; }); early.length = 0; void i; });
sheet.save(opt.out ?? '/tmp/weigh.png');
