/** On-screen control hints. Everything comes from the simulation's own tables, so a hint is never a lie. */
import type { MatchState } from '../shared/state';
import { Btn } from '../shared/input';
import { Mode } from '../shared/ids';
import type { InputManager } from '../input';
import { actionForBit, codeLabel, type Action } from '../input';
import { h } from './dom';

/** Mirrors sim/grapple's AvailableMove. */
export interface AvailableMove { kind: 'move' | 'sub' | 'strike' | 'defend' | 'escape'; id: number; label: string; b: number; mx: number; mz: number; hold: boolean; chance: number; cost: number; danger?: number }

const ORDER = [Btn.Guard, Btn.Mod, Btn.Body, Btn.Power, Btn.Head, Btn.Grapple, Btn.Sub, Btn.Burst, Btn.Disengage, Btn.LeadPunch, Btn.RearPunch, Btn.LeadKick, Btn.RearKick, Btn.SwitchStance];
export function keyFor(input: InputManager, a: Action): string { const c = input.bindings[input.device][a][0]; return c ? codeLabel(c) : input.device === 'gamepad' ? 'Left stick' : 'unbound'; }
/** Keys for a combination, in the order the hands reach for them. */
export function comboKeys(input: InputManager, bits: number, mx = 0, mz = 0): string[] {
  const out: string[] = [];
  if (input.device === 'gamepad') { if (mx || mz) out.push(`Stick ${mx > 0 ? 'right' : mx < 0 ? 'left' : mz > 0 ? 'down' : 'up'}`); }
  else {
    if (mx) out.push(keyFor(input, mx > 0 ? 'right' : 'left'));
    // Sideways works both ways round on the ground; showing one is enough.
    if (mz) out.push(keyFor(input, mz > 0 ? 'down' : 'up'));
  }
  for (const b of ORDER) if (bits & b) { const a = actionForBit(b); if (a) out.push(keyFor(input, a)); }
  return out;
}
export const keys = (labels: string[]): HTMLElement => h('span', { class: 'keys' }, labels.map((l, i) => [i > 0 && h('span', { class: 'plus' }, '+'), h('kbd', {}, l)]));

export interface HintRow { label: string; bits: number; mx: number; mz: number; hold: boolean; chance: number; urgent: boolean }
/** The few options worth showing right now. */
export function hintRows(s: MatchState, me: number, moves: AvailableMove[]): HintRow[] {
  if (s.fighters[me].mode !== Mode.Grappling) return [];
  const rows = moves.filter((m) => m.kind !== 'strike').map((m) => ({ label: m.label, bits: m.b, mx: m.mx, mz: m.mz, hold: m.hold, chance: m.chance, urgent: m.kind === 'defend' || (m.kind === 'escape' && s.grapple.sub.id !== 0) }));
  // The list arrives best first. Keep the best few, then show them in a fixed order, so a hint stays where it was
  // while its odds change.
  const place = (r: HintRow): number => (r.urgent ? 0 : 1000) + (r.bits & Btn.Disengage ? 400 : r.bits & Btn.Sub ? 300 : r.bits & Btn.Mod ? 200 : 100) + (r.mx > 0 ? 0 : r.mz !== 0 ? 1 : 2) * 10;
  return rows.sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.chance - a.chance).slice(0, 7).sort((a, b) => place(a) - place(b));
}
