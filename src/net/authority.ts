/** What server and clients must do identically around stepMatch. */
import { Btn, type InputFrame } from '../shared/input';
import { Finish } from '../shared/ids';
import type { Emit, MatchState } from '../shared/state';
import { hashState } from '../shared/stateCodec';
import { createMatch, DEFAULT_CONFIG, stepMatch } from '../sim';
import { endByForfeit } from '../sim/match';
import { DirectiveKind, type Directive } from './protocol';

export function applyDirective(s: MatchState, d: Directive, emit?: Emit): void {
  // Salt keeps the dice secret: without it a modified client could read rng from state and
  // foresee every knockout roll of the fight. See docs/NETWORKING.md.
  if (d.kind === DirectiveKind.Salt) s.rng = (s.rng ^ d.value) >>> 0;
  else if (d.kind === DirectiveKind.Forfeit) endByForfeit(s, d.value, Finish.Forfeit, emit);
  else if (d.kind === DirectiveKind.Disconnect) endByForfeit(s, d.value, Finish.Disconnect, emit);
}

const HOLDABLE = Btn.Body | Btn.Mod | Btn.Power | Btn.Guard;
const TAP_TICKS = 6;
const MOVE_TICKS = 24;
const HOLD_TICKS = 60;
/**
 * The best guess for a player whose newest known input is `last`, `age` ticks ago. The server uses the
 * same guess for a player whose input is late, so the opponent's prediction and the truth agree.
 * Repeating a held button can never fire a new action, because actions start on the press edge.
 */
export function guessInput(last: InputFrame, age: number): InputFrame {
  let { b, mx, mz } = last;
  if (age > TAP_TICKS) b &= HOLDABLE;
  if (age > MOVE_TICKS) { mx = 0; mz = 0; }
  if (age > HOLD_TICKS) b = 0;
  return { b, mx, mz };
}

/**
 * A number that differs if this build of the simulation, or this JavaScript engine, would compute a
 * different fight. Compared in the handshake, so a stale cached client is told to reload, not left to desync.
 */
export function simFingerprint(): number {
  let h = 0;
  for (let k = 0; k < 4; k++) {
    const s = createMatch({ ...DEFAULT_CONFIG, seed: 77 + k, weightClass: k & 1, fighters: k & 1 ? [4 + k, 7 - k] : [k, 3 - k] });
    for (let t = 0; t < 400; t++) {
      const m = (n: number): InputFrame => { const x = Math.imul(((t >> 3) + n * 977 + k * 31) | 1, 0x9e3779b1) >>> 0; return { b: (x >>> 5) & (x >>> 11) & 0x3fff, mx: ((x >>> 3) % 255) - 127, mz: ((x >>> 9) % 255) - 127 }; };
      stepMatch(s, [m(1), m(2)]);
    }
    h = Math.imul(h ^ hashState(s), 0x01000193) >>> 0;
  }
  return h;
}
