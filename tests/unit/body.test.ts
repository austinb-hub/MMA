/** Two people who press attack after attack from as close as they can get: the hardest thing for the picture, and what people do. Numbers and more detail: tools/probe/body.ts. */
import { expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { cloneState } from '../../src/shared/stateCodec';
import { Mode } from '../../src/shared/ids';
import { ROSTER } from '../../src/data/roster';
import { MatchAnim } from '../../src/render/anim/match';
import { Anatomy, CHANNELS, bounds, nameOf, read } from '../../src/render/anim/anatomy';
import { closest, segSeg } from '../../src/render/anim/collide';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { q4, qangle, qrel } from '../../src/render/core/q';
import { masher } from '../../tools/probe/masher';

it('two men who press everything at once keep their joints in range, stay out of each other and never jump from one attack to the next', () => {
  const hit = closest(), v = new Float64Array(CHANNELS), lo = new Float64Array(CHANNELS), hi = new Float64Array(CHANNELS), Q = q4(); let men = 0, up = 0, out = 0, deep = 0, whip = 0, worst = 0, where = '';
  for (const [F, seed] of [[[2, 3], 52], [[6, 7], 56], [[0, 1], 61], [[4, 5], 62]] as [[number, number], number][]) {
    const s = createMatch({ seed, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), who = [masher(seed + 1), masher(seed + 77)], an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, nodeClips()), books = an.f.map((f) => new Anatomy(f.rig)), last = [0, 1].map(() => ({ q: new Map<string, Float64Array>(), at: -9 }));
    for (let t = 0; t < 1800; t++) {
      const p = cloneState(s); stepMatch(s, [who[0](), who[1]()]); an.update(p, s, 1, 1 / 60); const standing = !s.grapple.pos && s.fighters.every((f) => f.mode === Mode.Standing);
      for (let i = 0; i < 2; i++) {
        const f = an.f[i], S = f.solver, P = S.pose; men++; read(S, books[i], v); bounds(v, f.grounded ? 1 : 0, lo, hi); let bad = false; for (let c = 0; c < CHANNELS; c++) { const x = Math.max(v[c] - hi[c], lo[c] - v[c]); if (x > 0.5) bad = true; if (x > worst) { worst = x; where = `${nameOf(c)} tick ${s.tick} of ${F}`; } } if (bad) out++;
        for (const n of ['uarmL', 'uarmR', 'farmL', 'farmR', 'thighL', 'thighR', 'shinL', 'shinR']) { const b = P.rig.id[n]; qrel(Q, P.W[P.rig.parent[b]], P.W[b]); const o = last[i].q.get(n); if (o && standing && last[i].at === s.tick - 1 && qangle(o, Q) > 1) whip++; last[i].q.set(n, Q.slice()); } last[i].at = s.tick;
      }
      if (!standing) continue; up++; let m = 0; for (const a of an.f[0].solver.caps.all) for (const b of an.f[1].solver.caps.all) { segSeg(hit, a.a, a.b, b.a, b.b); m = Math.max(m, a.r + b.r - hit.d); } if (m > 0.08) deep++;
    }
  }
  expect(up).toBeGreaterThan(400); expect(out / men, where).toBeLessThan(0.002); expect(worst, where).toBeLessThan(8); expect(deep / up).toBeLessThan(0.05) /* by the capsules, which are up to 4 cm off his skin: tests/unit/solid.test.ts asks the skin itself */; expect(whip).toBeLessThan(4);
}, 240000);
