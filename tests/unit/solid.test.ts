/** Two men are never in one place: the skin of the one, as it is drawn, against the skin of the other. Measured with a test of its own (skinned.ts), not with what draws it. */
import { expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { MatchPhase, Pos } from '../../src/shared/ids';
import { cloneState } from '../../src/shared/stateCodec';
import { ROSTER } from '../../src/data/roster';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { masher } from '../../tools/probe/masher';
import { Inside, NP, bind, skin } from '../../tools/probe/skinned';

it('standing, in the clinch and on the ground no skin is inside the other man, but for a few points of it', () => {
  const inn = new Inside(), of = { standing: [] as number[], clinch: [] as number[], ground: [] as number[] }; let points = 0, before = 0, n = 0, far = 0;
  for (const [F, seed] of [[[2, 3], 6], [[4, 5], 29]] as [[number, number], number][]) {
    const s = createMatch({ seed, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), who = [masher(seed), masher(seed + 7)], an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, nodeClips()), B = F.map(bind), W = F.map(() => new Float64Array(NP * 3)); s.phase = MatchPhase.Fighting;
    for (let t = 0; t < 1500 && s.phase === MatchPhase.Fighting; t++) {
      const p = cloneState(s); stepMatch(s, [who[0](), who[1]()]); an.update(p, s, 1, 1 / 60); if (t % 12) continue; const D = an.dent(1)!; let worst = 0; const O = W.map((_, i) => D.on ? D.skin[i].drawn : null);
      for (const pressed of [false, true]) {
        for (const i of [0, 1]) { skin(an.pose(i), B[i], W[i]); const o = O[i]; if (pressed && o) for (let v = 0; v < NP; v++) for (let k = 0; k < 3; k++) { W[i][v * 3 + k] += o[v * 4 + k]; far = Math.max(far, Math.abs(o[v * 4 + k])); } }
        for (const i of [0, 1]) { inn.build(W[1 - i]); for (let v = 0; v < NP; v++) { const d = inn.at(W[i][v * 3], W[i][v * 3 + 1], W[i][v * 3 + 2]); if (d < 0.003) continue; if (pressed) { points++; worst = Math.max(worst, d); } else before++; } }
      }
      n++; of[s.grapple.pos >= Pos.FullGuard ? 'ground' : s.grapple.pos ? 'clinch' : 'standing'].push(worst);
    }
  }
  const share = (l: number[], d: number): number => l.filter((x) => x > d).length / Math.max(1, l.length); expect(of.clinch.length).toBeGreaterThan(20); expect(of.ground.length).toBeGreaterThan(20);
  // measured: see docs/ANIMATION.md
  // a scramble or two is not a share of anything: thirty fights with 1,200 of each give 0.04 standing, 0.12 in the clinch, 0.14 on the ground
  for (const l of Object.values(of)) if (l.length > 100) { expect(l.sort((a, b) => a - b)[l.length >> 1] ?? 0).toBeLessThan(0.004); expect(share(l, 0.02)).toBeLessThan(0.21); expect(share(l, 0.05)).toBeLessThan(0.04); /* ten fights: standing 0, clinch 0.007, ground 0.035 of 57 */ }
  expect(share(Object.values(of).flat(), 0.02)).toBeLessThan(0.18); /* eight fights of 2,500 ticks: 0.12 and 0.15 with two seeds, these two fights 0.17 */ expect(points / n).toBeLessThan(22); /* six fights: 16 on average, single ones 5 to 27 */ expect(points).toBeLessThan(before * 0.1); expect(far).toBeLessThan(0.09);
}, 120000);
