/** Types a combination of the book for the first man, the way a person would, against somebody who is held where it lands. For tools and tests that want to look at how it ends. */
import type { InputFrame } from '../../src/shared/input';
import type { MatchState } from '../../src/shared/state';
import { ActionKind } from '../../src/shared/ids';
import { COMBO_BOOK, STRIKES, buttonsFor, rangeScale } from '../../src/sim/combat';
import { ROSTER } from '../../src/data/roster';
/** Call once a tick for his input. `ends`: which special strike; `at`: which of the combinations that lead to it. Null once the special is on its way. */
export function typist(ends: number, at = 0): (s: MatchState) => InputFrame | null {
  const b = COMBO_BOOK.filter((x) => x.ends === ends)[at]; let k = 0, held = 0, rest = 0, thrown = 0, was = 0, done = false;
  return (s) => {
    const [p, v] = s.fighters, a = p.action; if (a.kind === ActionKind.Strike && a.strike === ends) done = true; if (done) return null;
    const now = a.kind === ActionKind.Strike ? a.t : 0; if (now > 0 && (was === 0 || now < was)) thrown++; was = now;
    const at_ = a.kind === ActionKind.Strike && a.resolved < 0 ? thrown - 1 : thrown, next = STRIKES[at_ < b.steps.length - 1 ? b.steps[Math.max(0, at_)] : ends], w = Math.hypot(v.x - p.x, v.z - p.z) || 1, d = Math.max(0.7, Math.min(next.bestRange, next.maxRange - 0.1)) * rangeScale(ROSTER[p.def], next.limb >= 2);
    v.x = p.x + ((v.x - p.x) / w) * d; v.z = p.z + ((v.z - p.z) / w) * d; v.vx = v.vz = v.kx = v.kz = 0; v.mode = 0; v.crumpleT = 0; Object.assign(v.body, { stun: 0, stunTicks: 0, trauma: 0, body: 0, head: 0 }); p.stamina = 1;
    if (rest > 0) rest--; if (!held && !rest && k < b.steps.length && k <= thrown) held = 3; const i = { b: held ? buttonsFor(b.steps[k]) : 0, mx: 0, mz: 0 }; if (held && --held === 0) { k++; rest = 2; } return i;
  };
}
