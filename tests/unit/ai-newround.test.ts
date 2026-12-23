/** A combination cut off by the bell must not be answered in the next round: there is nothing to answer, and the CPU once crashed looking for it. */
import { expect, it } from 'vitest';
import { createMatch } from '../../src/sim';
import { Opponent } from '../../src/sim/ai/model';
import { Senses } from '../../src/sim/ai/senses';
it('forgets a combination that the bell cut off', () => {
  const s = createMatch({ seed: 1, weightClass: 0, fighters: [0, 1], rounds: 3, roundSeconds: 300 }), eyes = new Senses(1, 14), o = new Opponent(1, 1, null); o.observe(s, eyes.look(s));
  // In the middle of a chain that looks finished, exactly what the bell interrupts.
  const inner = o as unknown as { last: number; p: number[] | Float64Array }; inner.last = 2; o.chain = true; inner.p.fill(0); inner.p[inner.p.length - 1] = 1; expect(o.over).toBe(true);
  // For the first ticks of a round his eyes still show him the end of the last one.
  const old = eyes.look(s); s.tick += 6; s.round++; o.observe(s, old); expect(o.lastKind).toBe(-1); expect(o.over).toBe(false);
});
