/**
 * Film strips of the cases in grapple-audit.ts, no browser.
 *   npx tsx tools/grapple-film.ts holds "hold Mount s0 mid" --pair 2-0 --n 8 --step 6 --from 20 --views side,three,top --out /tmp/film.png
 * Every case whose name contains the text is one strip. Fighter 0 is red and has the first-named role; 1 is blue.
 */
import { BLUE, RED, Sheet, meshOf, orbit, skin } from './assets/soft';
import { Rig2, cases } from './grapple-audit';
import { Pos } from '../src/shared/ids';
const [kind, only, ...a] = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; };
const [x, y] = opt('pair', '2-0').split('-').map(Number), n = +opt('n', '8'), step = +opt('step', '6'), from = +opt('from', '1'), max = +opt('max', '4'), W = +opt('w', '220'), H = +opt('h', '200'), V: Record<string, [number, number]> = { side: [Math.PI / 2, 0.12], three: [0.7, 0.35], back: [Math.PI + 0.7, 0.35], front: [0.1, 0.15], top: [0.02, 1.3], far: [-Math.PI / 2, 0.12] }, views = opt('views', 'side,three').split(',');
const list = cases(kind).filter((c) => only.split('|').some((o) => c.name.includes(o))).slice(0, max), sheet = new Sheet(n * W, list.length * views.length * H), r = new Rig2(x, y), M = [meshOf(x), meshOf(y)];
list.forEach((c, row) => {
  let k = 0, i = 0; const tick = r.tick.bind(r), at: string[] = [];
  r.tick = (inp, m = true, tag = ''): void => {
    tick(inp, m, tag); if (!m) return; k++; if (k < from || (k - from) % step || i >= n) return; const P = [r.an.pose(0), r.an.pose(1)], g = r.s.grapple, up = Math.max(P[0].P[0][1], P[1].P[0][1]) > 0.62, C = [(P[0].P[0][0] + P[1].P[0][0]) / 2, up ? 0.85 : 0.35, (P[0].P[0][2] + P[1].P[0][2]) / 2], B = [0, 1].map((q) => ({ v: skin(M[q], P[q]), m: M[q], rgb: q ? BLUE : RED }));
    views.forEach((v, j) => sheet.tile(i * W, (row * views.length + j) * H, W, H, orbit(C, V[v][0], V[v][1], up ? 3.9 : 3.2), B)); at.push(`${g.move ? (g.mt / g.mdur).toFixed(2) : Pos[g.pos]}`); i++;
  };
  r.clear(); c.run(r); r.tick = tick; console.log(`row ${row}: ${c.name}  ${at.join(' ')}`);
});
const out = opt('out', '/tmp/grapple-film.png'); sheet.save(out); console.log('wrote', out);
