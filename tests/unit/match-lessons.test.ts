/** Every lesson step must be achievable with exactly the keys it shows, by someone with no finesse at all. */
import { describe, expect, it } from 'vitest';
import { LESSONS } from '../../src/app/lessons';
import { standApart } from '../../src/app/situations';
import { createMatch, stepMatch } from '../../src/sim';
import { Btn, NEUTRAL_INPUT, type InputFrame } from '../../src/shared/input';
import type { SimEvent } from '../../src/shared/state';
import { ROSTER } from '../../src/data/roster';
import { MatchPhase } from '../../src/shared/ids';

const LIMIT = 60 * 90;
describe('lessons', () => {
  for (const l of LESSONS) for (const [n, st] of l.steps.entries()) it(`${l.title}, step ${n + 1}: ${st.say.slice(0, 48)}`, () => {
    let done = -1, tries = 0;
    // A person tries again when it goes wrong, and never with quite the same timing.
    for (; tries < 12 && done < 0; tries++) {
      const s = createMatch({ seed: 23 + tries, weightClass: ROSTER[l.fighters[0]].weightClass, fighters: l.fighters, rounds: 1, roundSeconds: 300 });
      (st.scene ?? ((x: typeof s): void => standApart(x, 0.85)))(s);
      const memo = { n: 0, t: 0 }, keys = st.keys ?? [], beat = 14 + tries * 8, reactive = tries % 2 === 1; // every other try waits to see the strike coming
      for (let t = 0; t < LIMIT / 12 && done < 0; t++) {
        const [b, mx = 0, mz = 0] = keys.length ? keys[Math.floor(t / beat) % keys.length] : [0], down = t % beat > 6 && t % beat < beat - 3;
        // Punching range is the player's job: walk in when the step says nothing about direction.
        const far = Math.hypot(s.fighters[0].x - s.fighters[1].x, s.fighters[0].z - s.fighters[1].z) > 1.15 && s.grapple.pos === 0;
        const u = s.grapple.sub, his = s.fighters[1].action, seen = his.strike !== 0 && his.t >= 4 && his.t < his.startup + 6, go = reactive && st.partner ? seen : down;
        const me: InputFrame = { b: go ? b : 0, mx: reactive && !go ? (far ? 90 : 0) : mx * 127 || (far ? 90 : 0), mz: reactive && !go ? 0 : mz * 127 };
        // A hold: bring the weight back to the middle and squeeze there; caught, push for the edge, turn, and explode out there.
        if (u.id !== 0) { const g = s.grapple, k = g.top === 0 ? 1 : -1, x = g.wx * k, z = g.wz * k, r = Math.hypot(x, z); if (u.attacker === 0) { me.mx = Math.abs(x) > 0.15 ? -Math.sign(x) * 127 : 0; me.mz = Math.abs(z) > 0.15 ? -Math.sign(z) * 127 : 0; me.b = r < 0.4 ? Btn.Sub : 0; } else { me.mx = Math.floor(t / (36 + tries * 5)) % 2 ? 127 : -127; me.mz = 0; me.b = r > 0.62 && t % 8 < 4 ? Btn.Burst : 0; } }
        const ev: SimEvent[] = [], him = st.partner ? st.partner(s) : NEUTRAL_INPUT;
        stepMatch(s, [me, him], (e) => ev.push(e)); s.clock = s.rules.roundTicks;
        if (st.done(s, ev, memo)) done = t;
        if (s.phase !== MatchPhase.Fighting && done < 0) break;
      }
    }
    expect(done, `not done after ${tries} tries`).toBeGreaterThanOrEqual(0);
  });
});
