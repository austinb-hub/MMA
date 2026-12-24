/** What server and clients must do identically around stepMatch. */
import { Btn, type InputFrame } from '../shared/input';
import { SKILLS, budgetOf, buildDef, costOf } from '../shared/customBuild';
import { CLASS_ORDER, LIMIT, freshSpec } from '../shared/custom';
import { Finish } from '../shared/ids';
import type { Emit, MatchState, SimEvent } from '../shared/state';
import { hashState } from '../shared/stateCodec';
import { createMatch, DEFAULT_CONFIG, stepMatch } from '../sim';
import { endByForfeit } from '../sim/match';
import { Night } from '../sim/night';
import { DirectiveKind, type Directive } from './protocol';

export function applyDirective(s: MatchState, d: Directive, emit?: Emit): void {
  // Salt keeps the dice secret: without it a modified client could read rng from state and
  // foresee every knockout roll of the fight. See docs/NETWORKING.md.
  if (d.kind === DirectiveKind.Salt) s.rng = (s.rng ^ d.value) >>> 0;
  else if (d.kind === DirectiveKind.Forfeit) endByForfeit(s, d.value, Finish.Forfeit, emit);
  else if (d.kind === DirectiveKind.Disconnect) endByForfeit(s, d.value, Finish.Disconnect, emit);
}

/**
 * One tick of the truth, on the server and in every client's confirmed copy: directives, simulation, then what the building
 * remembers of it. Events of a directive carry this tick, not the settled one before it.
 */
export function stepTruth(s: MatchState, night: Night, inputs: readonly [InputFrame, InputFrame], directives: readonly Directive[], tick: number, emit?: Emit): void {
  const heard: SimEvent[] = [], note = (e: SimEvent): void => { heard.push(e); emit?.(e); };
  for (const d of directives) if (d.tick === tick) applyDirective(s, d, (e) => note({ ...e, tick }));
  stepMatch(s, inputs, note);
  night.step(s, heard);
}

const HOLDABLE = Btn.Body | Btn.Mod | Btn.Power | Btn.Guard;
/** Held for a glove touch before the fight; a held punch does nothing in one. */
const GLOVE = Btn.LeadPunch | Btn.RearPunch;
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
  if (age > TAP_TICKS) b &= HOLDABLE | GLOVE;
  if (age > MOVE_TICKS) { mx = 0; mz = 0; b &= HOLDABLE; }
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
    const s = createMatch({ ...DEFAULT_CONFIG, seed: 77 + k, weightClass: k & 1, fighters: k & 1 ? [4 + k, 7 - k] : [k, 3 - k] }), night = new Night(77 + k);
    for (let t = 0; t < 400; t++) {
      const m = (n: number): InputFrame => { const x = Math.imul(((t >> 3) + n * 977 + k * 31) | 1, 0x9e3779b1) >>> 0; return { b: (x >>> 5) & (x >>> 11) & 0x3fff, mx: ((x >>> 3) % 255) - 127, mz: ((x >>> 9) % 255) - 127 }; };
      stepTruth(s, night, [m(1), m(2)], [], t + 1);
    }
    h = Math.imul(h ^ hashState(s), 0x01000193) >>> 0;
    for (const b of night.encode()) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  }
  // The same for fighters somebody made: both sides build them from a code, so both must build the same man.
  for (const more of [{}, { weight: 1066, height: 190, fat: 14, tone: 71, arch: 7 }]) { const d = JSON.stringify(buildDef({ ...freshSpec(), ...more })); for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d.charCodeAt(i), 0x01000193) >>> 0; }
  // And what skills cost: with another price list one side would refuse a man the other has just let in.
  for (const v of [...SKILLS.flatMap((k) => [40, 70, 95].map((n) => costOf(k, n))), ...CLASS_ORDER.flatMap((c) => [170, 200].map((height) => budgetOf({ ...freshSpec(), height, weight: LIMIT[c] })))]) h = Math.imul(h ^ v, 0x01000193) >>> 0;
  return h;
}
