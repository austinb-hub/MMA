/** Do the clothes fit when he moves? Rest, stance, deep crouch, high knee, side split: npx tsx tools/assets/fit.ts 0,4 out.png */
import { nodeRig } from '../../src/render/body/loadNode';
import { ROSTER } from '../../src/data/roster';
import { BodySolver } from '../../src/render/anim/solver';
import { Goals } from '../../src/render/anim/goals';
import { Sheet, loadKit, meshOf, orbit, skin } from './soft';
const who = (process.argv[2] ?? '0,4').split(',').map(Number), W = 300, H = 300, P: [number, number[], number[], number[], number[]][] = [[0.97, [0.13, 0.08, 0], [-0.13, 0.08, 0], [0, 0, 1], [0, 0, 1]], [0.86, [0.15, 0.08, 0.28], [-0.15, 0.1, -0.3], [0.1, 0, 1], [-0.5, 0, 1]], [0.5, [0.24, 0.08, 0.05], [-0.24, 0.08, 0.05], [0.5, 0, 1], [-0.5, 0, 1]], [0.95, [0.12, 0.65, 0.35], [-0.12, 0.08, 0], [0.1, 0.5, 1], [0, 0, 1]], [0.8, [0.6, 0.08, 0], [-0.6, 0.08, 0], [0.4, 0, 1], [-0.4, 0, 1]]];
const S = new Sheet(W * P.length, H * 2 * who.length);
who.forEach((i, y) => { const r = nodeRig(i), m = meshOf(i), c = loadKit(ROSTER[i].id), k = r.k; P.forEach(([h, fl, fr, pl, pr], x) => {
  const s = new BodySolver(r), g = new Goals(); g.pelvis.set([0, h * k, 0]); if (h < 0.7) { g.pelvisQ.set([Math.sin(0.35), 0, 0, Math.cos(0.35)]); g.chestQ.set(g.pelvisQ); } g.pos[0].set([0.3, 1.3 * k, 0.4]); g.pos[1].set([-0.3, 1.3 * k, 0.4]); g.pole[0].set([1, -1, 0]); g.pole[1].set([-1, -1, 0]); [fl, fr].forEach((f, q) => g.pos[2 + q].set(f.map((v) => v * k))); g.pole[2].set(pl); g.pole[3].set(pr); s.solve(g);
  const B = [{ v: skin(m, s.pose), m, rgb: [225, 170, 140] }, { v: skin(c, s.pose), m: c, rgb: [110, 150, 220] }]; for (const [q, a] of [0.5, 2.6].entries()) S.tile(x * W, (y * 2 + q) * H, W, H, orbit([0, h * k - 0.14, 0], a, 0.05, 2.2, 28), B); }); });
S.save(process.argv[3] ?? '/tmp/fit.png');
