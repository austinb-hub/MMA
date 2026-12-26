/** On-screen control hints. Everything comes from the simulation's own tables, so a hint is never a lie. */
import type { MatchState } from '../shared/state';
import { Btn } from '../shared/input';
import { ActionKind, Mode, Move } from '../shared/ids';
import { STRIKES, canEnd, goesOn, inCombination, seqLength, strikeFor } from '../sim/combat';
import { shotComing } from '../sim/grapple';
import { actionForBit, codeLabel, type Action, type Bindings, type Brand, type Device } from '../input';
import { h } from './dom';
import { cap } from './glyphs';

/** Whose keys to name: the input manager, or a page showing the other device. */
export interface Reader { readonly bindings: Record<Device, Bindings>; readonly device: Device; /** Whose buttons, if not those the menus show. */ readonly brand?: Brand; /** Stands on the right of the picture: forward is left. */ readonly mirror?: boolean }

/** Mirrors sim/grapple's AvailableMove. */
export interface AvailableMove { kind: 'move' | 'sub' | 'strike' | 'defend' | 'escape'; id: number; label: string; b: number; mx: number; mz: number; hold: boolean; chance: number; cost: number; danger?: number; wait?: number }

const ORDER = [Btn.Guard, Btn.Mod, Btn.Body, Btn.Power, Btn.Head, Btn.Grapple, Btn.Sub, Btn.Burst, Btn.Disengage, Btn.LeadPunch, Btn.RearPunch, Btn.LeadKick, Btn.RearKick, Btn.SwitchStance];
/** The key's name, or 'pad:' and the button for glyphs.ts to draw. */
export function keyFor(input: Reader, a: Action): string { const pad = input.device === 'gamepad', stick = STICK[a], c = input.bindings[input.device][a][0]; const own = input.brand ? `@${input.brand}` : ''; return pad ? (stick ? `pad:ls-${stick}${own}` : c ? `pad:${c}${own}` : 'Not set') : c ? codeLabel(c) : 'Not set'; }
const STICK: Partial<Record<Action, string>> = { up: 'up', down: 'down', left: 'left', right: 'right' };
/** Keys for a combination, in the order the hands reach for them. */
export function comboKeys(input: Reader, bits: number, mx = 0, mz = 0): string[] {
  const out: string[] = []; if (input.mirror) { mx = -mx; mz = -mz; }
  if (input.device === 'gamepad') { if (mx || mz) out.push(keyFor(input, mx > 0 ? 'right' : mx < 0 ? 'left' : mz > 0 ? 'down' : 'up')); }
  else {
    if (mx) out.push(keyFor(input, mx > 0 ? 'right' : 'left'));
    // Sideways works both ways round on the ground; showing one is enough.
    if (mz) out.push(keyFor(input, mz > 0 ? 'down' : 'up'));
  }
  for (const b of ORDER) if (bits & b) { const a = actionForBit(b); if (a) out.push(keyFor(input, a)); }
  return out;
}
export const keys = (labels: string[]): HTMLElement => h('span', { class: 'keys' }, labels.map((l, i) => [i > 0 && h('span', { class: 'plus' }, '+'), cap(l)]));

export interface HintRow { label: string; bits: number; mx: number; mz: number; hold: boolean; chance: number; urgent: boolean; /** Cannot be done for a moment yet. */ later?: boolean; /** Held right now. */ next?: boolean; /** Ends the combination in something that can be had no other way. */ special?: boolean }
/** The few options worth showing right now. */
export function hintRows(s: MatchState, me: number, moves: AvailableMove[]): HintRow[] {
  if (s.fighters[me].mode !== Mode.Grappling) return [];
  // The submission display says what to do about the grip, so the list only adds what it does not.
  if (s.grapple.sub.id !== 0) moves = moves.filter((m) => m.kind === 'sub' && m.id !== s.grapple.sub.id);
  const rows = moves.filter((m) => m.kind !== 'strike').map((m) => ({ label: m.label, bits: m.b, mx: m.mx, mz: m.mz, hold: m.hold, chance: m.chance, later: (m.wait ?? 0) > 6, urgent: m.kind === 'defend' || (m.id === Move.SprawlDefend && m.kind === 'move' && shotComing(s)) || (m.kind === 'escape' && s.grapple.sub.id !== 0) }));
  // Two ways to the same thing are one option: the likelier stays.
  for (let i = rows.length - 1; i >= 0; i--) if (rows.some((r, k) => k !== i && r.label === rows[i].label && (r.chance > rows[i].chance || (r.chance === rows[i].chance && k < i)))) rows.splice(i, 1);
  // The list arrives best first. Keep the best few, then show them in a fixed order, so a hint stays where it was
  // while its odds change.
  const place = (r: HintRow): number => (r.urgent ? 0 : 1000) + (r.bits & Btn.Disengage ? 400 : r.bits & Btn.Sub ? 300 : r.bits & Btn.Mod ? 200 : 100) + (r.mx > 0 ? 0 : r.mz !== 0 ? 1 : 2) * 10;
  return rows.sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.chance - a.chance).slice(0, 6).sort((a, b) => place(a) - place(b));
}

/** Further apart than this nothing reaches, so the first thing to do is walk. */
const FAR = 1.75;
/** One of the four strike buttons as it is this moment. */
export interface PadCell { bits: number; label: string; state: 'on' | 'off' | 'next' | 'special' }
const FOUR = [Btn.LeadPunch, Btn.RearPunch, Btn.LeadKick, Btn.RearKick], HELD = Btn.Body | Btn.Mod | Btn.Power;
/**
 * The four strike buttons, always in the same place: the lead side on the left, the rear side on the right. Each says what it gives now, with the
 * distance and with whatever is held; in a combination the ones that go on are lit. Names come from the functions the simulation throws with. Null: he cannot strike.
 */
export function strikePad(s: MatchState, me: number): PadCell[] | null {
  const f = s.fighters[me], o = s.fighters[1 - me], a = f.action, mods = f.prevButtons & HELD, busy = a.kind === ActionKind.Strike && a.seq > 0;
  if (f.mode !== Mode.Standing || (o.mode !== Mode.Standing && o.mode !== Mode.KnockedDown) || (o.mode === Mode.KnockedDown && s.rules.striking)) return null;
  return FOUR.map((button, limb) => {
    const chain = busy ? inCombination(s, me, button, mods) : null, goes = chain !== null && goesOn(a.seq, limb), id = goes ? chain : strikeFor(s, me, button, button | mods);
    return { bits: button, label: STRIKES[id].name, state: f.offbeat > 0 || (busy && !goes) ? 'off' : goes ? (mods & Btn.Power && canEnd(a.seq, limb) ? 'special' : 'next') : 'on' };
  });
}
/** What holding the three modifiers does now, and the rest of what he can do on his feet. */
export function standingRows(s: MatchState, me: number): HintRow[] {
  const f = s.fighters[me], o = s.fighters[1 - me], d = Math.hypot(o.x - f.x, o.z - f.z);
  const row = (label: string, bits: number, x: Partial<HintRow> = {}): HintRow => ({ label, bits, mx: 0, mz: 0, hold: false, chance: -1, urgent: false, ...x });
  const hold = !s.rules.striking; if (!hold && f.mode === Mode.KnockedDown) return [];
  if (f.mode === Mode.KnockedDown) return f.downT > 0 || f.body.stun >= 0.62
    ? [row('Cover up', Btn.Guard, { hold: true, urgent: true }), row('Upkick', Btn.RearKick)] : [row('Get up', Btn.Disengage, { urgent: true }), row('Cover up', Btn.Guard, { hold: true }), row('Upkick', Btn.RearKick)];
  if (f.mode !== Mode.Standing) return [];
  const near = row('Step in', 0, { mx: 1 });
  if (o.mode === Mode.KnockedDown) return s.rules.striking ? [] : [...(d > 1.2 ? [near] : []), row('Follow him down', Btn.Grapple)];
  if (o.mode !== Mode.Standing) return [];
  const urgent: HintRow[] = [];
  if (o.action.kind === ActionKind.Shoot) urgent.push(row('Sprawl', Btn.Disengage, { urgent: true }));
  else if (f.body.stun > 0.45) urgent.push(row('Cover up', Btn.Guard, { hold: true, urgent: true }), ...(hold ? [row('Tie him up', Btn.Grapple, { urgent: true })] : []));
  // From the third strike on Commit is something else, and that is worth a colour.
  const a = f.action, end = a.kind === ActionKind.Strike && f.offbeat === 0 && seqLength(a.seq) >= 2 && [0, 1, 2, 3].some((l) => canEnd(a.seq, l)), on = (b: number): boolean => (f.prevButtons & b) !== 0;
  return [...urgent, ...(d > FAR ? [near] : []), row('Aim low', Btn.Body, { hold: true, next: on(Btn.Body) }), row('Technique', Btn.Mod, { hold: true, next: on(Btn.Mod) }), row(end ? 'Special finish' : 'Commit', Btn.Power, { hold: true, special: end, next: on(Btn.Power) }), ...(end ? [] : [row('Spin', Btn.Mod | Btn.Power, { hold: true, next: on(Btn.Mod) && on(Btn.Power) })]),
    ...(urgent.length > 1 ? [] : [row('Guard', Btn.Guard, { hold: true })]), ...(hold ? [row('Double leg', Btn.Body | Btn.Grapple)] : []), ...(hold && d < 1.12 && urgent.length < 2 ? [row('Tie him up', Btn.Grapple)] : [])];
}

/** The half dozen things a first fight needs, on the device in his hands. */
export function quickKeys(input: Reader): HTMLElement {
  const K = (...a: Action[]): HTMLElement[] => a.map((x) => cap(keyFor(input, x)));
  const rows: [HTMLElement[], string][] = [[input.device === 'keyboard' ? K('up', 'left', 'down', 'right') : [cap('pad:ls')], 'Move'], [K('leadPunch', 'rearPunch'), 'Punch'], [K('leadKick', 'rearKick'), 'Kick'], [K('guard'), 'Block'], [K('grapple'), 'Grab'], [K('disengage'), 'Let go, stand up']];
  return h('p', { class: 'quickkeys' }, rows.map(([k, t]) => h('span', {}, k, ` ${t}`)));
}
