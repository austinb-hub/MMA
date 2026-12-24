/** A screen that drew nothing for a while (hidden tab, reload, very slow machine) and wakes up in a clinch must not show men sitting in the air. */
import { expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { placeInPosition } from '../../src/sim/grapple';
import { POSITIONS } from '../../src/sim/grapple/graph';
import { cloneState } from '../../src/shared/stateCodec';
import { Pos } from '../../src/shared/ids';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';

it('men in a standing hold have a foot on the canvas in the first picture after a gap', () => {
  const still = { b: 0, mx: 0, mz: 0 }, lib = nodeClips(), holds = [Pos.CollarTie, Pos.OverUnder, Pos.DoubleUnderhooks, Pos.BodyLock, Pos.ThaiClinch, Pos.FrontHeadlock, Pos.RearStanding, Pos.FenceClinch];
  for (const [a, b, wc] of [[0, 1, 0], [7, 5, 1]]) for (const pos of holds) {
    expect(POSITIONS[pos].standing).toBe(true);
    const an = new MatchAnim([nodeRig(a), nodeRig(b)], [a, b], lib), s = createMatch({ seed: 5, weightClass: wc, fighters: [a, b], rounds: 1, roundSeconds: 120 });
    const run = (n: number): ReturnType<typeof cloneState> => { let p = cloneState(s); for (let t = 0; t < n; t++) { p = cloneState(s); stepMatch(s, [still, still]); } return p; };
    an.update(run(120), cloneState(s), 0.5, 1 / 60); placeInPosition(s, pos, 0); const p = run(60); if (s.grapple.pos !== pos) continue;
    an.update(p, cloneState(s), 0.5, 1);
    for (const f of an.f) { const P = f.drawn!.P, id = f.rig.id; expect(Math.min(P[id.footL][1], P[id.footR][1]), `fighter ${f.def.last}, hold ${pos}`).toBeLessThan(0.17); }
  }
}, 60000);
