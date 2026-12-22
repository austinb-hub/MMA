/** Eight men as black shapes at true relative height, front and side: npx tsx tools/assets/silhouettes.ts out.png */
import { nodeRig } from '../../src/render/body/loadNode';
import { BodySolver } from '../../src/render/anim/solver';
import { Goals } from '../../src/render/anim/goals';
import { Sheet, meshOf, orbit, skin } from './soft';
const W = 215, H = 400, S = new Sheet(W * 8, H * 2 + 300);
for (let i = 0; i < 8; i++) {
  const r = nodeRig(i), s = new BodySolver(r), g = new Goals(), k = r.k, m = meshOf(i), L = r.legLen + r.ankleH; g.pelvis.set([0, L * 0.99, 0]);
  for (let e = 0; e < 2; e++) { const d = e ? -1 : 1; g.pos[e].set([d * 0.34 * k, L * 0.93, 0.06]); g.pole[e].set([d, -0.2, -0.6]); g.pos[2 + e].set([d * 0.13 * k, r.ankleH, 0]); g.pole[2 + e].set([d * 0.2, 0, 1]); g.q[2 + e][1] = Math.sin(d * 0.12); g.q[2 + e][3] = Math.cos(d * 0.12); g.d[15 + (2 + e) * 11 + 10] = 1; g.d[65 + e] = 0.35; }
  s.solve(g); const v = skin(m, s.pose), at = [0, 1, 0]; S.tile(i * W, 0, W, H, orbit(at, 0, 0.02, 7, 17), [{ v, m, rgb: [6, 6, 6] }]); S.tile(i * W, H, W, H, orbit(at, Math.PI / 2, 0.02, 7, 17), [{ v, m, rgb: [6, 6, 6] }]);
  S.tile(i * W, H * 2, W, 300, orbit([0, r.height - 0.13, 0.05], 0.65, 0.03, 1.1, 20), [{ v, m, rgb: [235, 190, 165] }]);
}
S.save(process.argv[2] ?? '/tmp/silhouettes.png');
